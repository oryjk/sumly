package application

import (
	"context"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
)

// AdminService 提供管理端的用户只读查询：在入口处校验并归一化入参，查询与脱敏由 ports.AdminRepository 完成。
type AdminService struct {
	repository ports.AdminRepository
}

func NewAdminService(repo ports.AdminRepository) *AdminService {
	return &AdminService{repository: repo}
}

// ListAdmin 返回按筛选条件查询的一页用户列表；筛选条件不合法时返回 KindValidation，不会查询仓库。
func (s *AdminService) ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error) {
	normalized, err := domain.NormalizeAdminListFilter(filter)
	if err != nil {
		return domain.AdminListResult{}, err
	}
	result, err := s.repository.ListAdmin(ctx, normalized)
	if err != nil {
		return domain.AdminListResult{}, sharederror.Wrap(sharederror.KindInternal, "查询用户列表失败", err)
	}
	return result, nil
}

// GetAdmin 返回用户详情；userID 不是正整数时返回 KindValidation，用户不存在时返回 KindNotFound。
func (s *AdminService) GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, error) {
	if userID <= 0 {
		return domain.AdminUserDetail{}, sharederror.New(sharederror.KindValidation, "用户 ID 必须是正整数")
	}
	detail, found, err := s.repository.GetAdmin(ctx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, sharederror.Wrap(sharederror.KindInternal, "查询用户详情失败", err)
	}
	if !found {
		return domain.AdminUserDetail{}, sharederror.ErrNotFound
	}
	return detail, nil
}
