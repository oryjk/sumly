package postgres

import (
	"context"
	"fmt"

	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
	"github.com/jackc/pgx/v5/pgxpool"
)

var _ ports.ClientChannelRepository = (*ClientChannelRepository)(nil)

// ClientChannelRepository 负责持久化用户的客户端构建渠道（首次渠道不可变，最近渠道与活跃时间递增更新）。
type ClientChannelRepository struct {
	pool *pgxpool.Pool
}

func NewClientChannelRepository(pool *pgxpool.Pool) *ClientChannelRepository {
	return &ClientChannelRepository{pool: pool}
}

func (r *ClientChannelRepository) RecordClientChannel(ctx context.Context, userID int64, channel domain.ClientChannel) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO user_client_channels (user_id, first_channel, last_channel, last_seen_at)
		VALUES ($1, $2, $2, NOW())
		ON CONFLICT (user_id) DO UPDATE
		SET last_channel = EXCLUDED.last_channel,
		    last_seen_at = NOW()
	`, userID, string(channel))
	if err != nil {
		return fmt.Errorf("record client channel for user %d: %w", userID, err)
	}
	return nil
}
