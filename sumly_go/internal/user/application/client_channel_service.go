package application

import (
	"context"

	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
)

// ClientChannelService 按严格白名单记录用户的客观客户端构建渠道（X-App-Channel）。
// 缺失或非法渠道值会静默忽略且不访问数据库。
type ClientChannelService struct {
	repository ports.ClientChannelRepository
}

func NewClientChannelService(repo ports.ClientChannelRepository) *ClientChannelService {
	return &ClientChannelService{repository: repo}
}

// Record 仅当 userID 为正整数且 rawChannel 在白名单（appstore/testflight/debug）内时写库。
func (s *ClientChannelService) Record(ctx context.Context, userID int64, rawChannel string) error {
	if s == nil || s.repository == nil || userID <= 0 {
		return nil
	}
	channel, ok := domain.ParseClientChannel(rawChannel)
	if !ok {
		return nil
	}
	return s.repository.RecordClientChannel(ctx, userID, channel)
}
