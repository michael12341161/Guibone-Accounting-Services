/**
 * Safety properties of the change-aware list cache.
 *
 * The cache exists to paint rows before the network answers, which means it is
 * one bug away from showing someone stale or - much worse - someone else's
 * data. These tests pin the three things that make it safe to leave on: a
 * user-initiated read still resolves with fresh data, a write empties the
 * cache, and cached rows are never handed to a different signed-in user.
 */

const CLIENT_LIST_URL = "client_list.php";

function makeStaffSession(userId) {
  sessionStorage.setItem(
    "session:user",
    JSON.stringify({ id: userId, username: `user${userId}`, role_id: 2 })
  );
}

/**
 * Loads a fresh copy of the module so the module-scoped cache starts empty and
 * the persisted blob is re-read under whatever session the test just set up.
 */
function loadApiModule() {
  let mod;
  jest.isolateModules(() => {
    mod = require("./api");
  });
  return mod;
}

/** Answers every request from a queue, recording what was actually sent. */
function installAdapter(api, responses) {
  const sent = [];
  api.defaults.adapter = async (config) => {
    sent.push(config);
    const next = responses.shift();
    return {
      data: next ?? { success: true, clients: [] },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    };
  };
  return sent;
}

beforeEach(() => {
  sessionStorage.clear();
  jest.resetModules();
});

describe("change-aware list cache", () => {
  test("a user-initiated read still resolves with fresh data, not the cached rows", async () => {
    makeStaffSession(7);
    const { api, recordUserInteraction } = loadApiModule();

    const stale = { success: true, clients: [{ id: 1, name: "cached" }] };
    const fresh = { success: true, clients: [{ id: 1, name: "fresh" }] };
    installAdapter(api, [stale, fresh]);

    // Populate the cache.
    await api.get(CLIENT_LIST_URL);

    // Mark the next read as user-initiated, which is the path a page load takes.
    recordUserInteraction();

    const seenStale = [];
    const response = await api.get(CLIENT_LIST_URL, {
      monitoringStale: (data) => seenStale.push(data),
    });

    // The early callback got the cached rows...
    expect(seenStale).toHaveLength(1);
    expect(seenStale[0].clients[0].name).toBe("cached");
    // ...and the awaited value is still the fresh ones.
    expect(response.data.clients[0].name).toBe("fresh");
  });

  test("a caller that does not opt in is unaffected by the cache", async () => {
    makeStaffSession(7);
    const { api, recordUserInteraction } = loadApiModule();

    const first = { success: true, clients: [{ id: 1, name: "first" }] };
    const second = { success: true, clients: [{ id: 1, name: "second" }] };
    const sent = installAdapter(api, [first, second]);

    await api.get(CLIENT_LIST_URL);
    recordUserInteraction();
    const response = await api.get(CLIENT_LIST_URL);

    // Still hit the network, still got fresh data - the pre-existing contract.
    expect(sent).toHaveLength(2);
    expect(response.data.clients[0].name).toBe("second");
  });

  test("a write empties the cache so the next read cannot serve pre-write rows", async () => {
    makeStaffSession(7);
    const { api, recordUserInteraction } = loadApiModule();

    const before = { success: true, clients: [{ id: 1, name: "before" }] };
    installAdapter(api, [before, { success: true }, { success: true, clients: [] }]);

    await api.get(CLIENT_LIST_URL);
    await api.post("client_create.php", { name: "new" });

    recordUserInteraction();
    const seenStale = [];
    await api.get(CLIENT_LIST_URL, {
      monitoringStale: (data) => seenStale.push(data),
    });

    // Nothing was painted from cache: the POST cleared it.
    expect(seenStale).toHaveLength(0);
  });

  test("cached rows are never handed to a different signed-in user", async () => {
    makeStaffSession(7);
    const first = loadApiModule();
    installAdapter(first.api, [{ success: true, clients: [{ id: 1, name: "user7 data" }] }]);
    await first.api.get(CLIENT_LIST_URL);

    // Let the debounced persist write the blob out.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sessionStorage.getItem("monitoring:list-cache:v1")).toBeTruthy();

    // A different user signs in on the same tab without the blob being cleared.
    makeStaffSession(99);
    const second = loadApiModule();
    installAdapter(second.api, [{ success: true, clients: [] }]);

    second.recordUserInteraction();
    const seenStale = [];
    await second.api.get(CLIENT_LIST_URL, {
      monitoringStale: (data) => seenStale.push(data),
    });

    expect(seenStale).toHaveLength(0);
  });

  test("clearChangeAwareCache removes the persisted blob on logout", async () => {
    makeStaffSession(7);
    const { api, clearChangeAwareCache } = loadApiModule();
    installAdapter(api, [{ success: true, clients: [{ id: 1 }] }]);

    await api.get(CLIENT_LIST_URL);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sessionStorage.getItem("monitoring:list-cache:v1")).toBeTruthy();

    clearChangeAwareCache();
    expect(sessionStorage.getItem("monitoring:list-cache:v1")).toBeNull();
  });
});
