# 账号赠送权益

先执行迁移 00017，再升级 API。仅授权的数据库运维人员可写入 membership_grants。按已核实的 users.id 操作，每个账号一行。reason 只记授权原因，不填个人资料。没有公开写接口。

- 新赠送使用 INSERT，提供 user_id 和 reason，永久有效时 expires_at 留空，限时则显式写入带时区的截止时间。已有行冲突时先核对现有权益，避免覆盖永久授权。
- 撤销时针对该 user_id 把 revoked_at 设为 now()。重新授权需明确更新 granted_at、expires_at、reason 并清空 revoked_at。注销账号会级联移除，不按昵称或 Apple 登录标识继承。
- 登录、令牌刷新及 GET /api/v1/app/auth/me 只返回当前账号的有效赠送。membership.expires_at 为 Unix 秒或 null，未授权时省略 membership。iOS 83 起支持，应用回到前台联网刷新，离线沿用当前账号缓存并检查截止时间。退出后只保留 StoreKit 有效权益。
- 此操作不产生 Apple 交易，不会取消用户已有的自动续费。若后台需要限制付费资源，必须在服务端另行校验权限，不能依赖客户端展示状态。
