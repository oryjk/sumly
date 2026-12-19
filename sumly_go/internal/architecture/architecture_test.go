package architecture_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"reflect"
	"runtime"
	"strconv"
	"strings"
	"testing"

	macropostgres "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/postgres"
	macroapp "gitee.com/oryjk/sumly/sumly_go/internal/macro/application"
	macroports "gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/postgres"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/ports"
)

func TestMacroReadAndWriteCapabilitiesStaySeparate(t *testing.T) {
	for _, value := range []any{(*macropostgres.Reader)(nil), (*macroapp.MacroQuery)(nil), (*macroports.MacroReadStore)(nil)} {
		typ := reflect.TypeOf(value)
		if typ.Elem().Kind() == reflect.Interface {
			typ = typ.Elem()
		}
		for i := 0; i < typ.NumMethod(); i++ {
			name := typ.Method(i).Name
			for _, prefix := range []string{"Save", "Upsert", "Prune", "Seed", "Sync", "Delete"} {
				if strings.HasPrefix(name, prefix) {
					t.Errorf("macro reader %s exposes mutation %s", typ, name)
				}
			}
		}
	}
	for _, value := range []any{(*macropostgres.Writer)(nil), (*macroports.MacroWriteStore)(nil)} {
		typ := reflect.TypeOf(value)
		if typ.Elem().Kind() == reflect.Interface {
			typ = typ.Elem()
		}
		for i := 0; i < typ.NumMethod(); i++ {
			name := typ.Method(i).Name
			if strings.HasPrefix(name, "Get") || strings.HasPrefix(name, "Load") || strings.HasPrefix(name, "List") {
				t.Errorf("macro writer %s exposes query %s", typ, name)
			}
		}
	}
}

func TestMarketReadAndWriteCapabilitiesStaySeparate(t *testing.T) {
	for _, value := range []any{(*postgres.Reader)(nil), (*application.GoldQuery)(nil), (*ports.GoldReadStore)(nil)} {
		typ := reflect.TypeOf(value)
		if typ.Elem().Kind() == reflect.Interface {
			typ = typ.Elem()
		}
		for i := 0; i < typ.NumMethod(); i++ {
			name := typ.Method(i).Name
			for _, prefix := range []string{"Save", "Prune", "Seed", "Collect", "Sample", "Try", "Finish"} {
				if strings.HasPrefix(name, prefix) {
					t.Errorf("reader %s exposes mutation %s", typ, name)
				}
			}
		}
	}
	for _, value := range []any{(*postgres.Writer)(nil), (*application.GoldCollector)(nil), (*ports.GoldWriteStore)(nil)} {
		typ := reflect.TypeOf(value)
		if typ.Elem().Kind() == reflect.Interface {
			typ = typ.Elem()
		}
		for i := 0; i < typ.NumMethod(); i++ {
			name := typ.Method(i).Name
			if strings.HasPrefix(name, "Get") || strings.HasPrefix(name, "Load") || name == "SyncHistory" {
				t.Errorf("writer %s exposes query %s", typ, name)
			}
		}
	}
}
func TestHexagonalCoreImportsAndMarketDependencies(t *testing.T) {
	_, source, _, _ := runtime.Caller(0)
	root := filepath.Dir(filepath.Dir(source))
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		parts := strings.Split(filepath.ToSlash(rel), "/")
		if len(parts) < 3 {
			return nil
		}
		layer := parts[1]
		if layer != "domain" && layer != "application" && layer != "ports" {
			return nil
		}
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, 0)
		if err != nil {
			return err
		}
		for _, imp := range file.Imports {
			name, err := strconv.Unquote(imp.Path.Value)
			if err != nil {
				return err
			}
			if strings.Contains(name, "/adapters/") || strings.Contains(name, "/bootstrap") || strings.HasPrefix(name, "github.com/") || strings.HasPrefix(name, "golang.org/") || ((layer == "domain" || layer == "ports") && strings.Contains(name, "/application")) {
				t.Errorf("core dependency violation %s -> %s", rel, name)
			}
			if parts[0] == "holdings" && layer == "application" && name == "encoding/json" {
				t.Errorf("holdings application owns JSON encoding: %s", rel)
			}
		}
		if parts[0] == "macro" && layer == "application" {
			ast.Inspect(file, func(node ast.Node) bool {
				spec, ok := node.(*ast.TypeSpec)
				if !ok || spec.Name.Name != "MacroQuery" {
					return true
				}
				model, ok := spec.Type.(*ast.StructType)
				if !ok {
					return true
				}
				for _, field := range model.Fields.List {
					if selector, ok := field.Type.(*ast.SelectorExpr); ok {
						if selector.Sel.Name != "MacroReadStore" {
							t.Errorf("MacroQuery depends on %s", selector.Sel.Name)
						}
					}
					if ptr, ok := field.Type.(*ast.StarExpr); ok {
						if typ, ok := ptr.X.(*ast.Ident); ok && typ.Name == "MacroSyncer" {
							t.Errorf("MacroQuery directly depends on MacroSyncer")
						}
					}
				}
				return true
			})
			return nil
		}
		if parts[0] != "market" || layer != "application" {
			return nil
		}
		ast.Inspect(file, func(node ast.Node) bool {
			spec, ok := node.(*ast.TypeSpec)
			if !ok {
				return true
			}
			if spec.Name.Name != "GoldQuery" && spec.Name.Name != "GoldCollector" {
				return true
			}
			model, ok := spec.Type.(*ast.StructType)
			if !ok {
				return true
			}
			for _, field := range model.Fields.List {
				selector, ok := field.Type.(*ast.SelectorExpr)
				if ok {
					name := selector.Sel.Name
					if spec.Name.Name == "GoldQuery" && name != "GoldReadStore" {
						t.Errorf("GoldQuery depends on %s", name)
					}
					if spec.Name.Name == "GoldCollector" && (strings.Contains(name, "Reader") || strings.Contains(name, "ReadStore")) {
						t.Errorf("GoldCollector depends on reader %s", name)
					}
				}
				ptr, ok := field.Type.(*ast.StarExpr)
				if ok {
					if typ, ok := ptr.X.(*ast.Ident); ok && (typ.Name == "GoldQuery" || typ.Name == "GoldCollector") {
						t.Errorf("%s directly depends on %s", spec.Name.Name, typ.Name)
					}
				}
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestAdapterDependenciesRespectHexagonalBoundaries(t *testing.T) {
	_, source, _, _ := runtime.Caller(0)
	root := filepath.Dir(filepath.Dir(source))
	const internalPrefix = "gitee.com/oryjk/sumly/sumly_go/internal/"

	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		parts := strings.Split(filepath.ToSlash(rel), "/")
		if len(parts) < 4 || parts[1] != "adapters" {
			return nil
		}
		module := parts[0]
		adapterKind := parts[2]
		isHTTPAdapter := adapterKind == "http" || (module == "shared" && adapterKind == "httpapi")
		isPostgresAdapter := adapterKind == "postgres"

		file, err := parser.ParseFile(token.NewFileSet(), path, nil, 0)
		if err != nil {
			return err
		}
		for _, imp := range file.Imports {
			name, err := strconv.Unquote(imp.Path.Value)
			if err != nil {
				return err
			}
			// 任何 adapter 均不得反向依赖 bootstrap 组装层
			if strings.HasPrefix(name, internalPrefix+"bootstrap") {
				t.Errorf("adapter dependency violation %s -> %s (adapters must not depend on bootstrap)", rel, name)
			}
			// 非 HTTP（出站）adapter 不得反向依赖任何模块的 application 层或 Gin
			if !isHTTPAdapter {
				if strings.HasPrefix(name, internalPrefix) && strings.Contains(name, "/application") {
					t.Errorf("outbound adapter dependency violation %s -> %s (outbound adapters must not depend on application)", rel, name)
				}
				if name == "github.com/gin-gonic/gin" || strings.HasPrefix(name, "github.com/gin-gonic/gin/") {
					t.Errorf("non-HTTP adapter dependency violation %s -> %s (gin is restricted to HTTP adapters)", rel, name)
				}
			} else {
				// HTTP（入站）adapter 只能依赖本模块的 application，不得跨模块依赖其他模块的 application，也不得直接依赖 postgres/pgx/sqlc
				if strings.HasPrefix(name, internalPrefix) {
					impParts := strings.Split(strings.TrimPrefix(name, internalPrefix), "/")
					if len(impParts) >= 2 && impParts[1] == "application" && impParts[0] != module {
						t.Errorf("HTTP adapter cross-module application violation %s -> %s", rel, name)
					}
					if len(impParts) >= 3 && impParts[1] == "adapters" && impParts[2] == "postgres" {
						t.Errorf("HTTP adapter persistence violation %s -> %s", rel, name)
					}
				}
			}
			// pgx 与 sqlc 只能出现在 postgres adapter 中
			if !isPostgresAdapter {
				if strings.HasPrefix(name, "github.com/jackc/pgx") || strings.Contains(name, "/sqlc") {
					t.Errorf("non-postgres adapter dependency violation %s -> %s (pgx/sqlc restricted to postgres adapters)", rel, name)
				}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
