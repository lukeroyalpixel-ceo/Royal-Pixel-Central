export async function sendDiscordNotification({ title, description, color = 0xd9a85b, fields = [] }) {
  const webhookUrl = process.env.DISCORD_APPLICATION_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error("Discord notification skipped: webhook is not configured.");
    return { delivered: false };
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      embeds: [{
        title: String(title || "Royal Pixel Central").slice(0, 256),
        description: String(description || "").slice(0, 4000),
        color,
        fields: fields.slice(0, 20).map((field) => ({
          name: String(field.name || "Update").slice(0, 256),
          value: String(field.value || "—").slice(0, 1024),
          inline: Boolean(field.inline),
        })),
        footer: { text: "Royal Pixel Central • Personnel Management" },
        timestamp: new Date().toISOString(),
      }],
      allowed_mentions: { parse: [] },
    }),
  });

  if (!response.ok) {
    console.error("Discord notification delivery failed with status:", response.status);
    return { delivered: false };
  }

  return { delivered: true };
}
