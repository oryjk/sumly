package application

import (
	"context"
	"errors"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
)

// UpdateAdminProfileCommand 是更新用户运营归属分类与内部备注的入参。
type UpdateAdminProfileCommand struct {
	UserType  string
	AdminNote string
}

// UpdateAdminStatusCommand 是冻结或解冻用户账号的入参。
type UpdateAdminStatusCommand struct {
	Status string
	Reason string
}

// AdminService 提供管理端的用户查询、运营分类/备注更新与账号冻结/解冻用例：
// 在入口处校验并归一化入参，查询、脱敏与事务持久化由 ports.AdminRepository 完成。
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

// UpdateAdminProfile 更新用户的运营分类与内部备注，并同步写入操作日志。
func (s *AdminService) UpdateAdminProfile(ctx context.Context, userID int64, actor ports.AdminActor, cmd UpdateAdminProfileCommand) (domain.AdminUserProfileResult, error) {
	if userID <= 0 {
		return domain.AdminUserProfileResult{}, sharederror.New(sharederror.KindValidation, "用户 ID 必须是正整数")
	}
	userType, err := domain.NormalizeAdminUserType(cmd.UserType)
	if err != nil {
		return domain.AdminUserProfileResult{}, err
	}
	note, err := domain.NormalizeAdminNote(cmd.AdminNote)
	if err != nil {
		return domain.AdminUserProfileResult{}, err
	}
	result, err := s.repository.UpdateAdminProfile(ctx, userID, actor, userType, note)
	if err != nil {
		var businessError *sharederror.Error
		if errors.As(err, &businessError) && (businessError.Kind == sharederror.KindNotFound || businessError.Kind == sharederror.KindValidation || businessError.Kind == sharederror.KindConflict) {
			return domain.AdminUserProfileResult{}, err
		}
		return domain.AdminUserProfileResult{}, sharederror.Wrap(sharederror.KindInternal, "更新用户归属与备注失败", err)
	}
	return result, nil
}

// UpdateAdminStatus 冻结或解冻用户账号；状态未变化时返回 KindConflict，用户不存在返回 KindNotFound。
func (s *AdminService) UpdateAdminStatus(ctx context.Context, userID int64, actor ports.AdminActor, cmd UpdateAdminStatusCommand) (domain.AdminUserStatusResult, error) {
	if userID <= 0 {
		return domain.AdminUserStatusResult{}, sharederror.New(sharederror.KindValidation, "用户 ID 必须是正整数")
	}
	status, reason, err := domain.NormalizeAdminStatusChange(cmd.Status, cmd.Reason)
	if err != nil {
		return domain.AdminUserStatusResult{}, err
	}
	result, err := s.repository.UpdateAdminStatus(ctx, userID, actor, status, reason)
	if err != nil {
		var businessError *sharederror.Error
		if errors.As(err, &businessError) && (businessError.Kind == sharederror.KindNotFound || businessError.Kind == sharederror.KindValidation || businessError.Kind == sharederror.KindConflict) {
			return domain.AdminUserStatusResult{}, err
		}
		return domain.AdminUserStatusResult{}, sharederror.Wrap(sharederror.KindInternal, "更新用户状态失败", err)
	}
	return result, nil
}
