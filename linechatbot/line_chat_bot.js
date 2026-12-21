async function pushMessage() {
  const token = "q0jBST8Pjl0nNNTS6I66Sm5ih2jd3FNblOq9VP4qAwAABFQFOotdHV1U2s4UYn/t7CY3zc3kdRvhuZlfAQvwIrJSS4KhZ6FvbMyLUS0YkZgL7Ag16jkYtsKY3PJz50PnRG6Jg8BlZLW8iDmiC07T4gdB04t89/1O/w1cDnyilFU=";
  if (!token) {
    throw new Error("LINE_CHANNEL_ACCESS_TOKEN is not configured");
  }

  const response = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      to: "Ud8a57a3a17cc38612694c5f78c0e9272",
      messages: [{ type: "text", text: "test" }],
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`LINE push API returned HTTP ${response.status}`);
  }
}

module.exports = { pushMessage };
