import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { navigate, searchOf } from "./useAdminRoute.ts";

// navigate 只用到 window.location、window.history 与 popstate 事件。Node 里没有 window，
// 换成一个记下每次操作的假实现：operations 是按顺序发生的历史记录操作，events 是派发过的事件。
function installWindow(t: TestContext, start: string) {
  const location = { pathname: "/", search: "", hash: "" };
  const show = (path: string) => {
    const url = new URL(path, "http://localhost");
    location.pathname = url.pathname;
    location.search = url.search;
    location.hash = url.hash;
  };
  show(start);

  const operations: string[] = [];
  const events: string[] = [];
  Object.assign(globalThis, {
    window: {
      location,
      history: {
        pushState(state: unknown, _unused: string, path?: string | URL | null) {
          operations.push(`push ${String(path)} ${JSON.stringify(state)}`);
          show(String(path));
        },
        replaceState(state: unknown, _unused: string, path?: string | URL | null) {
          operations.push(`replace ${String(path)} ${JSON.stringify(state)}`);
          show(String(path));
        },
      },
      dispatchEvent(event: { type: string }) {
        events.push(event.type);
        return true;
      },
    },
    PopStateEvent: class FakePopStateEvent {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    },
  });
  t.after(() => {
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { PopStateEvent?: unknown }).PopStateEvent;
  });
  return { location, operations, events };
}

const USERS = "/sumly/admin/users";

test("navigating to another address pushes an entry and notifies the page", (t) => {
  const win = installWindow(t, USERS);
  navigate(`${USERS}?page=3`, { from: "users-list" });
  assert.deepEqual(win.operations, [`push ${USERS}?page=3 {"from":"users-list"}`]);
  assert.deepEqual(win.events, ["popstate"]);
  assert.equal(win.location.search, "?page=3");
});

test("navigating to the current address does nothing", (t) => {
  const win = installWindow(t, `${USERS}?page=3`);
  navigate(`${USERS}?page=3`);
  navigate(`${USERS}?page=3`, null, { replace: true });
  assert.deepEqual(win.operations, []);
  assert.deepEqual(win.events, []);
});

test("replace swaps the current entry instead of pushing one", (t) => {
  const win = installWindow(t, `${USERS}?page=9`);
  navigate(`${USERS}?page=2`, { from: "users-list" }, { replace: true });
  assert.deepEqual(win.operations, [`replace ${USERS}?page=2 {"from":"users-list"}`]);
  assert.deepEqual(win.events, ["popstate"]);
  assert.equal(win.location.search, "?page=2");
});

test("replace keeps the address bar and the page in step across several steps", (t) => {
  const win = installWindow(t, USERS);
  navigate(`${USERS}?page=2`);
  navigate(`${USERS}?page=3`, null, { replace: true });
  navigate(`${USERS}?page=3`);
  assert.deepEqual(win.operations, [
    `push ${USERS}?page=2 null`,
    `replace ${USERS}?page=3 null`,
  ]);
  assert.deepEqual(win.events, ["popstate", "popstate"]);
});

test("the search is the part from the first question mark up to a fragment", () => {
  assert.equal(searchOf(USERS), "");
  assert.equal(searchOf(`${USERS}?page=3&member=granted`), "?page=3&member=granted");
  assert.equal(searchOf(`${USERS}?page=3#top`), "?page=3");
  assert.equal(searchOf(`${USERS}#top`), "");
  // 片段里的问号不是查询串的开始。
  assert.equal(searchOf(`${USERS}#top?x=1`), "");
  // 搜索词里的问号是编码过的，不会被当成分隔符。
  assert.equal(searchOf(`${USERS}?q=%3F&page=2`), "?q=%3F&page=2");
  // 地址以单独一个问号结尾时，location.search 是空串。
  assert.equal(searchOf(`${USERS}?`), "");
});
