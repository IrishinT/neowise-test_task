import { after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

process.env.PORT = "0";
const { server } = await import("./server.mjs");
after(() => server.close());
if (!server.listening) await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/api/triage`;

async function post(body, expectedCode = 200) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  assert.equal(response.status, expectedCode, body);
  return response.json();
}

test("Пустой или некорректный ввод", async () => {
  for (const body of ["", "{", "null", "{}", ...["", " \n ", null, 42, [], {}].map(
    text => JSON.stringify({ text })
  )]) {
    assert.deepEqual(await post(body, 400), { status: "invalid_input" }, body);
  }
});

for (const [text, topic] of [["Доставка", "delivery"], ["Цена", "pricing"], ["Привет", "other"]]) {
  test(`Готовый черновик для темы ${topic}`, async () => {
    const result = await post(JSON.stringify({ text }));
    assert.equal(result.status, "ready");
    assert.equal(result.topic, topic);
    assert.match(result.draft, /\S/);
  });
}

for (const text of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]", "[timeout]"]) {
  test(`Ручной разбор при ${text}`, async () => {
    const start = performance.now();
    const result = await post(JSON.stringify({ text }));
    assert.deepEqual(result, { status: "manual_review", topic: null, draft: null });
    if (text === "[timeout]") {
      // Допуск на HTTP и планировщик. Без отмены имитатор ждёт 1200 мс.
      assert.ok(performance.now() - start < 800);
    }
  });
}
