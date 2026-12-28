package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/bartoszliberda/gocom-backend/internal/database"
	"github.com/bartoszliberda/gocom-backend/internal/ws"
	"github.com/jackc/pgx/v5"
)

type ServerSettingsResponse struct {
	ServerName string `json:"server_name"`
}

type UpdateServerSettingsRequest struct {
	ServerName string `json:"server_name"`
}

func GetServerSettings(w http.ResponseWriter, r *http.Request) {
	var res ServerSettingsResponse

	err := database.DB.QueryRow(r.Context(), `
		SELECT server_name
		FROM server_settings
		LIMIT 1`,
	).Scan(&res.ServerName)

	if err != nil {
		http.Error(w, `{"error":"Server settings not found"}`, http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(res)
}

func UpdateServerSettings(w http.ResponseWriter, r *http.Request, hub *ws.Hub) {
	var req UpdateServerSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid request body"}`, http.StatusBadRequest)
		return
	}

	trimmedName := strings.TrimSpace(req.ServerName)
	if trimmedName == "" || utf8.RuneCountInString(trimmedName) > 100 {
		http.Error(w, `{"error":"Server name must be between 1 and 100 characters"}`, http.StatusBadRequest)
		return
	}

	var updatedName string
	err := database.DB.QueryRow(r.Context(), `
		UPDATE server_settings
		SET server_name = $1, updated_at = CURRENT_TIMESTAMP
		RETURNING server_name`,
		trimmedName,
	).Scan(&updatedName)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.Error(w, `{"error":"Server settings not found"}`, http.StatusNotFound)
			return
		}
		http.Error(w, `{"error":"Failed to update server settings"}`, http.StatusInternalServerError)
		return
	}

	res := ServerSettingsResponse{ServerName: updatedName}
	hub.BroadcastEvent("SERVER_UPDATE", res)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(res)
}
