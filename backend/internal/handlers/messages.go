package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/bartoszliberda/gocom-backend/internal/database"
	"github.com/bartoszliberda/gocom-backend/internal/middleware"
	"github.com/bartoszliberda/gocom-backend/internal/ws"
	"github.com/jackc/pgx/v5"
)

type MessageResponse struct {
	ID        int       `json:"id"`
	ChannelID int       `json:"channel_id"`
	Content   string    `json:"content"`
	IsEdited  bool      `json:"is_edited"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Sender struct {
		ID        int     `json:"id"`
		Username  string  `json:"username"`
		AvatarURL *string `json:"avatar_url"`
	} `json:"sender"`
}

type SendMessageRequest struct {
	Content string `json:"content"`
}

type UpdateMessageRequest struct {
	Content string `json:"content"`
}

func GetChannelMessages(w http.ResponseWriter, r *http.Request) {
	channelIDStr := r.PathValue("channelID")
	channelID, err := strconv.Atoi(channelIDStr)
	if err != nil {
		http.Error(w, `{"error":"Invalid channel ID"}`, http.StatusBadRequest)
		return
	}

	// AI Generated SQL Query
	rows, err := database.DB.Query(r.Context(), `
		SELECT m.id, m.channel_id, m.content, m.is_edited, m.created_at, m.updated_at, u.id, u.username, u.avatar_url
		FROM messages m
		JOIN users u ON m.user_id = u.id
		WHERE m.channel_id = $1
		ORDER BY m.created_at DESC
		LIMIT 50`,
		channelID,
	)

	if err != nil {
		http.Error(w, `{"error":"Failed to fetch messages"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var messages []MessageResponse

	for rows.Next() {
		var msg MessageResponse
		if err := rows.Scan(
			&msg.ID,
			&msg.ChannelID,
			&msg.Content,
			&msg.IsEdited,
			&msg.CreatedAt,
			&msg.UpdatedAt,
			&msg.Sender.ID,
			&msg.Sender.Username,
			&msg.Sender.AvatarURL,
		); err != nil {
			http.Error(w, `{"error":"Error parsing messages"}`, http.StatusInternalServerError)
			return
		}
		messages = append(messages, msg)
	}

	if messages == nil {
		messages = []MessageResponse{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(messages)
}

func SendMessage(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	channelIDStr := r.PathValue("channelID")
	channelID, err := strconv.Atoi(channelIDStr)
	if err != nil {
		http.Error(w, `{"error":"Invalid channel ID"}`, http.StatusBadRequest)
		return
	}

	userID, ok := r.Context().Value(middleware.UserIDKey).(int)
	if !ok {
		http.Error(w, `{"error":"Unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req SendMessageRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Content) == "" {
		http.Error(w, `{"error":"Message content cannot be empty"}`, http.StatusBadRequest)
		return
	}

	var newMessageID int
	var isEdited bool
	var createdAt time.Time
	var updatedAt time.Time
	err = database.DB.QueryRow(r.Context(), `
		INSERT INTO messages (channel_id, user_id, content)
		VALUES ($1, $2, $3)
		RETURNING id, is_edited, created_at, updated_at`,
		channelID, userID, req.Content,
	).Scan(&newMessageID, &isEdited, &createdAt, &updatedAt)

	if err != nil {
		http.Error(w, `{"error":"Failed to save message"}`, http.StatusInternalServerError)
		return
	}

	var username string
	var AvatarURL *string
	database.DB.QueryRow(r.Context(), `
		SELECT username, avatar_url
		FROM users
		WHERE id = $1`,
		userID,
	).Scan(&username, &AvatarURL)

	fullMessage := MessageResponse{
		ID:        newMessageID,
		ChannelID: channelID,
		Content:   req.Content,
		IsEdited:  isEdited,
		CreatedAt: createdAt,
		UpdatedAt: updatedAt,
	}

	fullMessage.Sender.ID = userID
	fullMessage.Sender.Username = username
	fullMessage.Sender.AvatarURL = AvatarURL

	hub.BroadcastEvent("MESSAGE_CREATE", fullMessage)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(fullMessage)
}

func UpdateMessage(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	messageID, err := strconv.Atoi(r.PathValue("messageID"))
	if err != nil {
		http.Error(w, `{"error":"Invalid message ID"}`, http.StatusBadRequest)
		return
	}

	userID, ok := r.Context().Value(middleware.UserIDKey).(int)
	if !ok {
		http.Error(w, `{"error":"Unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req UpdateMessageRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid request body"}`, http.StatusBadRequest)
		return
	}

	trimmedContent := strings.TrimSpace(req.Content)
	if trimmedContent == "" {
		http.Error(w, `{"error":"Message content cannot be empty"}`, http.StatusBadRequest)
		return
	}

	var ownerID int
	err = database.DB.QueryRow(r.Context(), `
		SELECT user_id
		FROM messages
		WHERE id = $1`,
		messageID,
	).Scan(&ownerID)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.Error(w, `{"error":"Message not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"Failed to fetch message"}`, http.StatusInternalServerError)
		return
	}

	if ownerID != userID {
		http.Error(w, `{"error":"You can only edit your own messages"}`, http.StatusForbidden)
		return
	}

	var fullMessage MessageResponse
	err = database.DB.QueryRow(r.Context(), `
		UPDATE messages
		SET content = $1, is_edited = TRUE, updated_at = CURRENT_TIMESTAMP
		WHERE id = $2
		RETURNING id, channel_id, content, is_edited, created_at, updated_at`,
		trimmedContent, messageID,
	).Scan(
		&fullMessage.ID,
		&fullMessage.ChannelID,
		&fullMessage.Content,
		&fullMessage.IsEdited,
		&fullMessage.CreatedAt,
		&fullMessage.UpdatedAt,
	)

	if err != nil {
		http.Error(w, `{"error":"Failed to update message"}`, http.StatusInternalServerError)
		return
	}

	var username string
	var avatarURL *string
	database.DB.QueryRow(r.Context(), `
		SELECT username, avatar_url
		FROM users
		WHERE id = $1`,
		userID,
	).Scan(&username, &avatarURL)

	fullMessage.Sender.ID = userID
	fullMessage.Sender.Username = username
	fullMessage.Sender.AvatarURL = avatarURL

	hub.BroadcastEvent("MESSAGE_UPDATE", fullMessage)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(fullMessage)
}

func DeleteMessage(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	messageID, err := strconv.Atoi(r.PathValue("messageID"))
	if err != nil {
		http.Error(w, `{"error":"Invalid message ID"}`, http.StatusBadRequest)
		return
	}

	userID, ok := r.Context().Value(middleware.UserIDKey).(int)
	if !ok {
		http.Error(w, `{"error":"Unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var channelID int
	var ownerID int
	err = database.DB.QueryRow(r.Context(), `
		SELECT channel_id, user_id
		FROM messages
		WHERE id = $1`,
		messageID,
	).Scan(&channelID, &ownerID)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.Error(w, `{"error":"Message not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"Failed to fetch message"}`, http.StatusInternalServerError)
		return
	}

	if ownerID != userID {
		http.Error(w, `{"error":"You can only delete your own messages"}`, http.StatusForbidden)
		return
	}

	_, err = database.DB.Exec(r.Context(), `DELETE FROM messages WHERE id = $1`, messageID)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete message"}`, http.StatusInternalServerError)
		return
	}

	hub.BroadcastEvent("MESSAGE_DELETE", map[string]int{
		"id":         messageID,
		"channel_id": channelID,
	})

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Message deleted"})
}
