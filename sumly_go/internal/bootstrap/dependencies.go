package bootstrap

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	analyticshttp "gitee.com/oryjk/sumly/sumly_go/internal/analytics/adapters/http"
	analyticspostgres "gitee.com/oryjk/sumly/sumly_go/internal/analytics/adapters/postgres"
	analyticsapplication "gitee.com/oryjk/sumly/sumly_go/internal/analytics/application"
	appconfighttp "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/http"
	appconfigpassword "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/password"
	appconfigpostgres "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/postgres"
	appconfigapplication "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/credentials"
	authhttp "gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/http"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/jwt"
	authpostgres "gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/postgres"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/wechat"
	authapplication "gitee.com/oryjk/sumly/sumly_go/internal/auth/application"
	feedbackfeishu "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/feishu"
	feedbackhttp "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/http"
	feedbackminio "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/minio"
	feedbackpostgres "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/postgres"
	feedbackapplication "gitee.com/oryjk/sumly/sumly_go/internal/feedback/application"
	holdingshttp "gitee.com/oryjk/sumly/sumly_go/internal/holdings/adapters/http"
	holdingspostgres "gitee.com/oryjk/sumly/sumly_go/internal/holdings/adapters/postgres"
	holdingsapplication "gitee.com/oryjk/sumly/sumly_go/internal/holdings/application"
	knowledgehttp "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/adapters/http"
	knowledgeseed "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/adapters/seed"
	knowledgeapplication "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/application"
	macrobitcoin "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/bitcoin"
	macrocftc "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/cftc"
	macrofred "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/fred"
	macrohttp "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/http"
	macroimf "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/imf"
	macropostgres "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/postgres"
	macroseedcsv "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/seedcsv"
	macrospdr "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/spdr"
	macrotreasury "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/treasury"
	macroyahoo "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/yahoo"
	macroapplication "gitee.com/oryjk/sumly/sumly_go/internal/macro/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/eastmoney"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/feed"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/historical"
	markethttp "gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/http"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/jijinhao"
	marketpostgres "gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/postgres"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/sge"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/sina"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/yahoo"
	marketapplication "gitee.com/oryjk/sumly/sumly_go/internal/market/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	membershiphttp "gitee.com/oryjk/sumly/sumly_go/internal/membership/adapters/http"
	membershippostgres "gitee.com/oryjk/sumly/sumly_go/internal/membership/adapters/postgres"
	membershipapplication "gitee.com/oryjk/sumly/sumly_go/internal/membership/application"
	minireviewhttp "gitee.com/oryjk/sumly/sumly_go/internal/minireview/adapters/http"
	minireviewpostgres "gitee.com/oryjk/sumly/sumly_go/internal/minireview/adapters/postgres"
	minireviewapplication "gitee.com/oryjk/sumly/sumly_go/internal/minireview/application"
	notificationhttp "gitee.com/oryjk/sumly/sumly_go/internal/notifications/adapters/http"
	notificationpostgres "gitee.com/oryjk/sumly/sumly_go/internal/notifications/adapters/postgres"
	notificationwechat "gitee.com/oryjk/sumly/sumly_go/internal/notifications/adapters/wechat"
	notificationapp "gitee.com/oryjk/sumly/sumly_go/internal/notifications/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/shared/alerts"
	userhttp "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/http"
	userpostgres "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/postgres"
	userapplication "gitee.com/oryjk/sumly/sumly_go/internal/user/application"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	jwtTTL         = 24 * time.Hour
	wechatEndpoint = "https://api.weixin.qq.com/sns/jscode2session"
)

type Dependencies struct {
	Holdings              *holdingshttp.Handler
	NativeAuth            *authhttp.NativeHandler
	TrustedProxies        []string
	GoldInstruments       *markethttp.InstrumentsHandler
	Knowledge             *knowledgehttp.Handler
	MarketAdminStatus     *markethttp.AdminStatusHandler
	AuthMiddleware        *authhttp.Middleware
	UserAuth              *authhttp.Handler
	AppUsers              *userhttp.AppHandler
	ActiveUsers           authhttp.ActiveUserChecker
	ClientChannelRecorder ClientChannelRecorder
	GoldMarket            *markethttp.Handler
	GoldSync              *markethttp.SyncHandler
	GoldHistory           *markethttp.HistoryHandler
	Notifications         *notificationhttp.Handler
	Macro                 *macrohttp.Handler
	MacroAdmin            *macrohttp.AdminHandler
	AppConfig             *appconfighttp.Handler
	Feedback              *feedbackhttp.Handler
	Analytics             *analyticshttp.Handler
	Membership            *membershiphttp.Handler
	MiniReview            *minireviewhttp.Handler
	AdminUsers            *userhttp.AdminHandler
	AdminStaticDir        string
}

func buildPoolConfig(databaseURL string, poolCfg DBPoolConfig) (*pgxpool.Config, error) {
	parsed, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse PostgreSQL config: %w", err)
	}
	defaults := defaultDBPoolConfig()
	maxConns := poolCfg.MaxConns
	if maxConns <= 0 {
		maxConns = defaults.MaxConns
	}
	minConns := poolCfg.MinConns
	if !poolCfg.minConnsConfigured && minConns <= 0 {
		minConns = defaults.MinConns
	}
	if minConns < 0 {
		minConns = 0
	}
	if minConns > maxConns {
		minConns = maxConns
	}
	maxConnLifetime := poolCfg.MaxConnLifetime
	if maxConnLifetime <= 0 {
		maxConnLifetime = defaults.MaxConnLifetime
	}
	maxConnIdleTime := poolCfg.MaxConnIdleTime
	if maxConnIdleTime <= 0 {
		maxConnIdleTime = defaults.MaxConnIdleTime
	}
	healthCheckPeriod := poolCfg.HealthCheckPeriod
	if healthCheckPeriod <= 0 {
		healthCheckPeriod = defaults.HealthCheckPeriod
	}

	parsed.MaxConns = maxConns
	parsed.MinConns = minConns
	parsed.MaxConnLifetime = maxConnLifetime
	parsed.MaxConnIdleTime = maxConnIdleTime
	parsed.HealthCheckPeriod = healthCheckPeriod
	return parsed, nil
}

func BuildDependencies(ctx context.Context, config Config) (Dependencies, func(), error) {
	poolConfig, err := buildPoolConfig(config.DatabaseURL, config.DBPool)
	if err != nil {
		return Dependencies{}, nil, err
	}
	// 黄金课堂词条为内嵌只读资产：启动即解析并校验，内容非法时拒绝启动。
	knowledgeCatalog, err := knowledgeseed.Load()
	if err != nil {
		return Dependencies{}, nil, err
	}
	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return Dependencies{}, nil, fmt.Errorf("open PostgreSQL pool: %w", err)
	}
	closePool := func() { pool.Close() }
	if err := pool.Ping(ctx); err != nil {
		closePool()
		return Dependencies{}, nil, fmt.Errorf("ping PostgreSQL: %w", err)
	}

	tokens, err := jwt.NewService(config.JWTSecret, jwtTTL)
	if err != nil {
		closePool()
		return Dependencies{}, nil, fmt.Errorf("create JWT service: %w", err)
	}
	nativeHandler, authMiddleware, err := buildNative(config, pool, tokens)
	if err != nil {
		closePool()
		return Dependencies{}, nil, err
	}

	userRepository := userpostgres.NewRepository(pool)
	appUserService := userapplication.NewAppService(userRepository)
	appUserHandler := userhttp.NewAppHandler(appUserService)
	clientChannelService := userapplication.NewClientChannelService(userpostgres.NewClientChannelRepository(pool))
	if nativeHandler != nil {
		nativeHandler.SetClientChannelRecorder(clientChannelService.Record)
	}
	wechatClient := wechat.NewClient(&http.Client{Timeout: 10 * time.Second}, wechatEndpoint, config.WechatAppID, config.WechatAppSecret)
	wechatLogin := authapplication.NewWechatLogin(wechatClient, userRepository, tokens)
	var devLogin authhttp.DevLoginUseCase
	if config.DevLoginEnabled {
		// 纵深防御：dev 登录允许任意 identifier 直接换取 JWT，启用必须在日志中可见。
		slog.Warn("dev login endpoint is enabled (DEV_LOGIN_ENABLED=true); never enable in production")
		login := authapplication.NewDevLogin(userRepository, tokens)
		devLogin = login
	}
	userAuthHandler := authhttp.NewHandler(wechatLogin, devLogin)

	alertNotifier := alerts.NewFeishuNotifier(config.FeishuAlertWebhookURL, nil)
	onFeedSwitch := func(switchCtx context.Context, event feed.SwitchEvent) {
		slog.Warn("market feed switched", "name", event.Name, "from", event.From, "to", event.To, "consecutive_failures", event.ConsecutiveFailures, "reason", event.Reason)
		title := fmt.Sprintf("行情源切换：%s (%s -> %s)", event.Name, event.From, event.To)
		body := fmt.Sprintf("连续失败：%d\n原因：%s", event.ConsecutiveFailures, event.Reason)
		alertNotifier.Notify(switchCtx, "market:fallback:"+event.Name+":"+event.To, title, body)
	}

	sinaClient := sina.NewClient(&http.Client{Timeout: 10 * time.Second})
	goldReader := marketpostgres.NewReader(pool)
	goldQuery := marketapplication.NewGoldQuery(goldReader)
	goldWriter := marketpostgres.NewWriter(pool)
	goldMarketHandler := markethttp.NewHandler(goldQuery)

	annual, err := historical.AnnualGold()
	if err != nil {
		closePool()
		return Dependencies{}, nil, err
	}
	if err := goldWriter.SeedAnnual(ctx, annual); err != nil {
		closePool()
		return Dependencies{}, nil, fmt.Errorf("seed annual history: %w", err)
	}
	historyHandler := markethttp.NewHistoryHandler(marketapplication.NewStoredGoldHistory(goldQuery, goldReader))

	fallbackFX := jijinhao.NewCachedYahooFXProvider(&http.Client{Timeout: 10 * time.Second}, "", time.Minute)
	domesticQuotePrimary := sina.NewInstrumentClient(sinaClient, "gds_AU9999", "AU9999", "CNY")
	domesticQuoteSecondary := jijinhao.NewQuoteClient(&http.Client{Timeout: 10 * time.Second}, jijinhao.CodeAU9999, "AU9999", "CNY", fallbackFX)
	domesticQuote := &feed.FallbackQuoteSource{
		Name:          "au9999-quote",
		Primary:       domesticQuotePrimary,
		Secondary:     domesticQuoteSecondary,
		PrimaryName:   "sina",
		SecondaryName: "jijinhao",
		OnSwitch:      onFeedSwitch,
	}
	domesticIntraday := &feed.FallbackIntradaySource{
		Name:          "au9999-intraday",
		Primary:       jijinhao.NewClient(&http.Client{Timeout: 10 * time.Second}, "JO_71"),
		Secondary:     eastmoney.NewClient(&http.Client{Timeout: 10 * time.Second}, eastmoney.SecIDAU9999),
		PrimaryName:   "jijinhao",
		SecondaryName: "eastmoney",
		OnSwitch:      onFeedSwitch,
	}
	londonPrimary := sina.NewInstrumentClient(sinaClient, "hf_XAU", "XAUUSD", "USD")
	londonSecondary := jijinhao.NewQuoteClient(&http.Client{Timeout: 10 * time.Second}, jijinhao.CodeXAUUSD, "XAUUSD", "USD", fallbackFX)
	londonQuote := &feed.FallbackQuoteSource{
		Name:          "xauusd-quote",
		Primary:       londonPrimary,
		Secondary:     londonSecondary,
		PrimaryName:   "sina",
		SecondaryName: "jijinhao",
		OnSwitch:      onFeedSwitch,
	}
	londonSource := feed.Source{
		Quote:    londonQuote,
		Daily:    londonPrimary,
		Intraday: londonPrimary,
	}
	legacyGoldSource := feed.Source{
		Quote:    londonQuote,
		Daily:    sinaClient,
		Intraday: sinaClient,
	}
	goldCollector := marketapplication.NewGoldCollector(legacyGoldSource, goldWriter)
	domesticSource := feed.Source{
		Quote:    domesticQuote,
		Daily:    &sge.Client{HTTP: &http.Client{Timeout: 20 * time.Second}},
		Intraday: domesticIntraday,
	}
	comexSymbol := config.ComexGoldSymbol
	comexSource := &yahoo.Client{HTTP: &http.Client{Timeout: 10 * time.Second}, Symbol: comexSymbol, FX: londonQuote}
	comexReader := marketpostgres.NewNativeReader(pool, comexSymbol)
	au9999Reader := marketpostgres.NewNativeReader(pool, "AU9999")
	xauusdReader := marketpostgres.NewNativeReader(pool, "XAUUSD")
	comexInstrument := domain.Instrument{ID: "comex-gold", Name: "纽约黄金期货", Symbol: comexSymbol, Kind: "future", Currency: "USD", Unit: "USD/troy_oz", QuoteSource: "yahoo", DailySource: "yahoo", Exchange: "COMEX", Contract: config.ComexGoldContract, DelaySeconds: 1800}
	au9999Instrument := domain.Instrument{ID: "au9999", Name: "国内黄金", Symbol: "AU9999", Kind: "spot", Currency: "CNY", Unit: "CNY/g", QuoteSource: "sina", DailySource: "sge", Exchange: "SGE"}
	xauusdInstrument := domain.Instrument{ID: "xauusd", Name: "伦敦现货黄金", Symbol: "XAUUSD", Kind: "spot", Currency: "USD", Unit: "USD/troy_oz", QuoteSource: "sina", DailySource: "sina"}
	markets := []marketapplication.InstrumentMarket{
		{Instrument: comexInstrument, Service: marketapplication.NewNativeGoldQuery(comexReader)},
		{Instrument: au9999Instrument, Service: marketapplication.NewNativeGoldQuery(au9999Reader)},
		{Instrument: xauusdInstrument, Service: marketapplication.NewNativeGoldQuery(xauusdReader)},
	}
	instruments := marketapplication.NewInstruments(markets)
	instrumentsHandler := markethttp.NewInstrumentsHandler(instruments)
	comexCollector := marketapplication.NewNativeGoldCollector(comexSource, marketpostgres.NewNativeWriter(pool, comexSymbol))
	au9999Collector := marketapplication.NewNativeGoldCollector(domesticSource, marketpostgres.NewNativeWriter(pool, "AU9999"))
	xauusdCollector := marketapplication.NewNativeGoldCollector(londonSource, marketpostgres.NewNativeWriter(pool, "XAUUSD"))
	collectors := []*marketapplication.GoldCollector{
		goldCollector,
		comexCollector,
		au9999Collector,
		xauusdCollector,
	}
	marketAdminStatusHandler := markethttp.NewAdminStatusHandler(marketapplication.NewAdminMarketStatusService([]marketapplication.MarketInstrumentProbe{
		{
			Instrument:        au9999Instrument,
			UsedByIOS:         true,
			HasIntraday:       true,
			PrimaryQuote:      "sina",
			SecondaryQuote:    "jijinhao",
			PrimaryIntraday:   "jijinhao",
			SecondaryIntraday: "eastmoney",
			DailySourceName:   "sge",
			Reader:            au9999Reader,
			CollectorHealth:   au9999Collector.Health,
			QuoteFailover:     domesticQuote.Status,
			IntradayFailover:  domesticIntraday.Status,
		},
		{
			Instrument:      xauusdInstrument,
			UsedByIOS:       true,
			HasIntraday:     true,
			PrimaryQuote:    "sina",
			SecondaryQuote:  "jijinhao",
			PrimaryIntraday: "sina",
			DailySourceName: "sina",
			Reader:          xauusdReader,
			CollectorHealth: xauusdCollector.Health,
			QuoteFailover:   londonQuote.Status,
		},
		{
			Instrument:      comexInstrument,
			UsedByIOS:       false,
			HasIntraday:     false,
			PrimaryQuote:    "yahoo",
			DailySourceName: "yahoo",
			Reader:          comexReader,
			CollectorHealth: comexCollector.Health,
		},
	}))
	for _, collector := range collectors {
		collector.SetOnAnomaly(func(anomalyCtx context.Context, prev, curr domain.GoldQuote) {
			title := fmt.Sprintf("行情异常跳变拦截：%s", curr.Symbol)
			body := fmt.Sprintf("前值：%.4f (%s)\n新值：%.4f (%s)", prev.Price, prev.AsOf.Format(time.RFC3339), curr.Price, curr.AsOf.Format(time.RFC3339))
			alertNotifier.Notify(anomalyCtx, "market:anomaly:"+curr.Symbol, title, body)
		})
	}

	samplerCtx, stopSampler := context.WithCancel(ctx)
	var workers sync.WaitGroup
	if config.Native.Enabled {
		workers.Add(1)
		go func() {
			defer workers.Done()
			ticker := time.NewTicker(time.Hour)
			defer ticker.Stop()
			for {
				select {
				case <-samplerCtx.Done():
					return
				case <-ticker.C:
					cleanupCtx, cancel := context.WithTimeout(samplerCtx, 30*time.Second)
					if err := authpostgres.NewNativeStore(pool).Cleanup(cleanupCtx); err != nil {
						slog.Warn("native auth cleanup failed")
					}
					cancel()
				}
			}
		}()
	}

	for _, collector := range collectors {
		workers.Add(3)
		go func() { defer workers.Done(); collector.CollectRealtime(samplerCtx) }()
		go func() { defer workers.Done(); collector.CollectDaily(samplerCtx) }()
		go func() { defer workers.Done(); collector.CollectIntraday(samplerCtx) }()
	}

	macroReader := macropostgres.NewReader(pool)
	macroWriter := macropostgres.NewWriter(pool)
	macroQuery := macroapplication.NewMacroQuery(macroReader)
	macroHandler := macrohttp.NewHandlerWithOptions(macroQuery, macrohttp.HandlerOptions{
		OfficialAccountName: config.MacroOfficialAccountName,
		OfficialAccountNote: config.MacroOfficialAccountNote,
		InternalToken:       config.MacroInternalToken,
	})
	seedCSV := macroseedcsv.New()
	macroSyncer := macroapplication.NewMacroSyncer(macroReader, macroWriter, macroapplication.SyncSources{
		Treasury:  macrotreasury.New(nil),
		FRED:      macrofred.New(nil, config.FREDAPIKey),
		Yahoo:     macroyahoo.New(nil),
		SPDR:      macrospdr.New(nil),
		CFTC:      macrocftc.New(nil),
		Bitcoin:   macrobitcoin.New(nil),
		IMF:       macroimf.New(nil, seedCSV),
		SeedCSV:   seedCSV,
		AlertFunc: alertNotifier.Notify,
	})
	if config.MacroSyncEnabled {
		workers.Add(1)
		go func() {
			defer workers.Done()
			macroSyncer.RunScheduler(samplerCtx, 6*time.Hour)
		}()
	}
	macroManualStore := macropostgres.NewManualStore(pool)
	macroAdminSvc := macroapplication.NewMacroAdminService(macroReader, macroManualStore, macroSyncer.Recompute).
		WithSyncControls(macroapplication.SyncControls{
			TriggerSync: macroSyncer.TriggerSyncAsync,
			SyncRuntime: macroSyncer.RuntimeState,
		})
	macroAdminHandler := macrohttp.NewAdminHandler(macroAdminSvc)

	closeAll := func() { stopSampler(); workers.Wait(); closePool() }

	// 持仓提醒订阅消息：模板 ID 与字段全部来自配置，缺失时能力检测报不可用，
	// 不会用假模板顶替。路由仍注册，让前端能明确知道「不可用」而非静默失败。
	notificationCredentials, err := credentials.New(config.JWTSecret)
	if err != nil {
		closeAll()
		return Dependencies{}, nil, fmt.Errorf("create notification credentials: %w", err)
	}
	notificationHandler := notificationhttp.NewHandler(notificationapp.HoldingAlerts{
		Store: notificationpostgres.NewStore(pool),
		Quotes: marketQuoteReader{
			domestic:      au9999Reader,
			international: xauusdReader,
		},
		Holdings: holdingsReader{
			repository: holdingspostgres.NewRepository(pool),
		},
		Wechat: notificationwechat.New(nil, config.WechatAppID, config.WechatAppSecret),
		Crypto: notificationCredentials,
		Template: notificationapp.TemplateConfig{
			TemplateID: config.HoldingNotificationTemplateID,
			Fields: map[string]string{
				"price":     config.HoldingNotificationFieldPrice,
				"kind":      config.HoldingNotificationFieldKind,
				"threshold": config.HoldingNotificationFieldTarget,
			},
		},
	})
	notificationHandler.ActorUserID = notificationActorUserID(&authMiddleware, appUserService)

	adminAuthService := appconfigapplication.NewAdminAuthService(
		appconfigpostgres.NewAdminAuthRepository(pool),
		appconfigpassword.NewBcryptHasher(),
		config.AdminAPIToken,
	)
	if config.AdminBootstrapPassword != "" {
		if err := adminAuthService.EnsureBootstrapAdmin(ctx, config.AdminBootstrapUsername, config.AdminBootstrapPassword); err != nil {
			closeAll()
			return Dependencies{}, nil, fmt.Errorf("ensure bootstrap admin: %w", err)
		}
	}

	appConfigHandler := appconfighttp.NewHandler(
		appconfigapplication.NewService(appconfigpostgres.NewRepository(pool)),
		appconfighttp.HandlerOptions{
			AdminAuth:   adminAuthService,
			AdminToken:  config.AdminAPIToken,
			CORSOrigins: config.AdminCORSOrigins,
		},
	)

	feedbackStorage := feedbackminio.NewClient(feedbackminio.Config{
		Endpoint:  config.FeedbackMinIOEndpoint,
		AccessKey: config.FeedbackMinIOAccessKey,
		SecretKey: config.FeedbackMinIOSecretKey,
		Bucket:    config.FeedbackMinIOBucket,
		Region:    config.FeedbackMinIORegion,
	})
	feedbackNotifier := feedbackfeishu.NewNotifier(config.FeishuFeedbackWebhookURL, nil)
	feedbackService := feedbackapplication.NewService(
		feedbackpostgres.NewRepository(pool),
		feedbackStorage,
		feedbackNotifier,
		feedbackapplication.ServiceOptions{
			MinIOPublicURLPrefix: config.FeedbackMinIOPublicURLPrefix,
			PublicBaseURL:        config.FeedbackPublicBaseURL,
		},
	)
	feedbackHandler := feedbackhttp.NewHandler(feedbackService, feedbackhttp.HandlerOptions{
		Tokens: &authMiddleware,
	})
	analyticsService := analyticsapplication.NewService(
		analyticspostgres.NewRepository(pool),
		analyticsapplication.ServiceOptions{},
	)
	analyticsHandler := analyticshttp.NewHandler(analyticsService)
	membershipHandler := membershiphttp.NewHandler(membershipapplication.NewService(membershippostgres.NewRepository(pool)))
	miniReviewRepository := minireviewpostgres.NewRepository(pool)
	miniReviewService := minireviewapplication.NewService(miniReviewRepository, miniReviewRepository, miniReviewRepository, nil, config.MiniReviewControlUserIDs)
	miniReviewHandler := minireviewhttp.NewHandler(miniReviewService, config.MiniReviewAPIKey)

	return Dependencies{
		Holdings:              holdingshttp.NewHandler(holdingsapplication.NewService(holdingspostgres.NewRepository(pool))),
		NativeAuth:            nativeHandler,
		TrustedProxies:        config.Native.TrustedProxies,
		GoldInstruments:       instrumentsHandler,
		Knowledge:             knowledgehttp.NewHandler(knowledgeapplication.NewQuery(knowledgeCatalog)),
		MarketAdminStatus:     marketAdminStatusHandler,
		AuthMiddleware:        &authMiddleware,
		UserAuth:              userAuthHandler,
		AppUsers:              appUserHandler,
		ActiveUsers:           appUserService,
		ClientChannelRecorder: clientChannelService,
		GoldMarket:            goldMarketHandler,
		GoldSync:              markethttp.NewSyncHandler(marketapplication.NewHistorySync(goldReader, instruments.Catalog())),
		GoldHistory:           historyHandler,
		Notifications:         notificationHandler,
		Macro:                 macroHandler,
		MacroAdmin:            macroAdminHandler,
		AppConfig:             appConfigHandler,
		Feedback:              feedbackHandler,
		Analytics:             analyticsHandler,
		Membership:            membershipHandler,
		MiniReview:            miniReviewHandler,
		AdminUsers:            userhttp.NewAdminHandler(userapplication.NewAdminService(userpostgres.NewAdminRepository(pool))),
		AdminStaticDir:        config.AdminStaticDir,
	}, closeAll, nil
}
