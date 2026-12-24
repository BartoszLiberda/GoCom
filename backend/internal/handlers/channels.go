package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/bartoszliberda/gocom-backend/internal/database"
	"github.com/bartoszliberda/gocom-backend/internal/ws"
	"github.com/jackc/pgx/v5"
)

type Channel struct {
	ID         int    `json:"id"`
	CategoryID *int   `json:"category_id"`
	Name       string `json:"name"`
	Type       string `json:"type"`
}

type Category struct {
	ID       int       `json:"id"`
	Name     string    `json:"name"`
	Channels []Channel `json:"channels"`
}

type CreateChannelRequest struct {
	Name       string `json:"name"`
	Type       string `json:"type"`
	CategoryID *int   `json:"category_id"`
}

type UpdateChannelRequest struct {
	Name       string `json:"name"`
	CategoryID *int   `json:"category_id"`
}

func GetChannels(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	catRows, err := database.DB.Query(ctx, `
		SELECT id, name
		FROM channel_categories
		ORDER BY position ASC
	`)
	if err != nil {
		http.Error(w, `{"error":"Failed to fetch categories"}`, http.StatusInternalServerError)
		return
	}
	defer catRows.Close()

	categoryMap := make(map[int]*Category)
	var categories []Category

	for catRows.Next() {
		var cat Category
		if err := catRows.Scan(&cat.ID, &cat.Name); err != nil {
			http.Error(w, `{"error":"Error parsing categories"}`, http.StatusInternalServerError)
			return
		}
		cat.Channels = []Channel{}
		categoryMap[cat.ID] = &cat
		categories = append(categories, cat)
	}

	chanRows, err := database.DB.Query(ctx, `
		SELECT id, category_id, name, type
		FROM channels
		ORDER BY position ASC
	`)
	if err != nil {
		http.Error(w, `{"error":"Failed to fetch channels"}`, http.StatusInternalServerError)
		return
	}
	defer chanRows.Close()

	var unmappedChannels []Channel

	for chanRows.Next() {
		var ch Channel
		if err := chanRows.Scan(&ch.ID, &ch.CategoryID, &ch.Name, &ch.Type); err != nil {
			http.Error(w, `{"error":"Error parsing channels"}`, http.StatusInternalServerError)
			return
		}

		if ch.CategoryID != nil {
			if cat, exists := categoryMap[*ch.CategoryID]; exists {
				cat.Channels = append(cat.Channels, ch)
			}
		} else {
			unmappedChannels = append(unmappedChannels, ch)
		}
	}

	var finalCategories []Category
	for _, cat := range categories {
		finalCategories = append(finalCategories, *categoryMap[cat.ID])
	}

	response := map[string]interface{}{
		"categories":   finalCategories,
		"top_channels": unmappedChannels,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func GetChannel(w http.ResponseWriter, r *http.Request) {
	channelIDStr := r.PathValue("channelID")

	var ch Channel
	err := database.DB.QueryRow(r.Context(), `
		SELECT id, category_id, name, type 
		FROM channels 
		WHERE id = $1`,
		channelIDStr,
	).Scan(&ch.ID, &ch.CategoryID, &ch.Name, &ch.Type)

	if err != nil {
		http.Error(w, `{"error":"Channel not found"}`, http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ch)
}

func CreateChannel(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	var req CreateChannelRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		http.Error(w, "Invalid channel payload", http.StatusBadRequest)
		return
	}

	if req.Type != "text" && req.Type != "voice" {
		http.Error(w, "Channel type must be 'text' or 'voice'", http.StatusBadRequest)
		return
	}

	var id int
	var categoryID *int
	var name, chType string
	err := database.DB.QueryRow(
		r.Context(),
		`INSERT INTO channels (name, type, category_id) VALUES ($1, $2, $3) RETURNING id, category_id, name, type`,
		strings.TrimSpace(req.Name), req.Type, req.CategoryID,
	).Scan(&id, &categoryID, &name, &chType)

	if err != nil {
		http.Error(w, "Failed to create channel", http.StatusInternalServerError)
		return
	}

	created := Channel{
		ID:         id,
		CategoryID: categoryID,
		Name:       name,
		Type:       chType,
	}
	hub.BroadcastEvent("CHANNEL_CREATE", created)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(created)
}

func UpdateChannel(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	channelID, err := strconv.Atoi(r.PathValue("channelID"))
	if err != nil {
		http.Error(w, `{"error":"Invalid channel ID"}`, http.StatusBadRequest)
		return
	}

	var req UpdateChannelRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		http.Error(w, `{"error":"Invalid channel payload"}`, http.StatusBadRequest)
		return
	}

	var updated Channel
	err = database.DB.QueryRow(
		r.Context(),
		`UPDATE channels SET name = $1, category_id = $2 WHERE id = $3 RETURNING id, category_id, name, type`,
		strings.TrimSpace(req.Name), req.CategoryID, channelID,
	).Scan(&updated.ID, &updated.CategoryID, &updated.Name, &updated.Type)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.Error(w, `{"error":"Channel not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"Failed to update channel"}`, http.StatusInternalServerError)
		return
	}

	hub.BroadcastEvent("CHANNEL_UPDATE", updated)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(updated)
}

func DeleteChannel(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	channelID, err := strconv.Atoi(r.PathValue("channelID"))
	if err != nil {
		http.Error(w, `{"error":"Invalid channel ID"}`, http.StatusBadRequest)
		return
	}

	cmdTag, err := database.DB.Exec(r.Context(), `DELETE FROM channels WHERE id = $1`, channelID)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete channel"}`, http.StatusInternalServerError)
		return
	}

	if cmdTag.RowsAffected() == 0 {
		http.Error(w, `{"error":"Channel not found"}`, http.StatusNotFound)
		return
	}

	hub.BroadcastEvent("CHANNEL_DELETE", map[string]int{"id": channelID})

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Channel deleted"})
}
