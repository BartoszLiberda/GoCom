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

type CreateCategoryRequest struct {
	Name string `json:"name"`
}

type UpdateCategoryRequest struct {
	Name string `json:"name"`
}

func CreateCategory(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	var req CreateCategoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		http.Error(w, "Invalid category name", http.StatusBadRequest)
		return
	}

	var id int
	var name string
	err := database.DB.QueryRow(
		r.Context(),
		`INSERT INTO channel_categories (name) VALUES ($1) RETURNING id, name`,
		strings.TrimSpace(req.Name),
	).Scan(&id, &name)

	if err != nil {
		http.Error(w, "Failed to create category", http.StatusInternalServerError)
		return
	}

	created := Category{
		ID:       id,
		Name:     name,
		Channels: []Channel{},
	}

	hub.BroadcastEvent("CATEGORY_CREATE", created)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(created)
}

func UpdateCategory(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	categoryID, err := strconv.Atoi(r.PathValue("categoryID"))
	if err != nil {
		http.Error(w, `{"error":"Invalid category ID"}`, http.StatusBadRequest)
		return
	}

	var req UpdateCategoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		http.Error(w, `{"error":"Invalid category name"}`, http.StatusBadRequest)
		return
	}

	var id int
	var name string
	err = database.DB.QueryRow(
		r.Context(),
		`UPDATE channel_categories SET name = $1 WHERE id = $2 RETURNING id, name`,
		strings.TrimSpace(req.Name), categoryID,
	).Scan(&id, &name)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.Error(w, `{"error":"Category not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"Failed to update category"}`, http.StatusInternalServerError)
		return
	}

	updated := map[string]any{
		"id":   id,
		"name": name,
	}
	hub.BroadcastEvent("CATEGORY_UPDATE", updated)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(updated)
}

func DeleteCategory(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	categoryID, err := strconv.Atoi(r.PathValue("categoryID"))
	if err != nil {
		http.Error(w, `{"error":"Invalid category ID"}`, http.StatusBadRequest)
		return
	}

	cmdTag, err := database.DB.Exec(r.Context(), `DELETE FROM channel_categories WHERE id = $1`, categoryID)
	if err != nil {
		http.Error(w, `{"error":"Failed to delete category"}`, http.StatusInternalServerError)
		return
	}

	if cmdTag.RowsAffected() == 0 {
		http.Error(w, `{"error":"Category not found"}`, http.StatusNotFound)
		return
	}

	hub.BroadcastEvent("CATEGORY_DELETE", map[string]int{"id": categoryID})

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Category deleted"})
}
