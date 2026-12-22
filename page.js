// @ts-check
// page.js: runs in the browser. It starts a conversation, shows the persona
// and writes down what the persona says.
import { createNuanceConversation } from "@nuancelabs/js-sdk";

const video = /** @type {HTMLVideoElement} */ (
  document.querySelector("#avatar-video")
);
const audio = /** @type {HTMLAudioElement} */ (
  document.querySelector("#avatar-audio")
);
const transcript = /** @type {HTMLElement} */ (
  document.querySelector("#transcript")
);

const conversation = createNuanceConversation({
  // Asks your server (server.mjs) for a session token each time a
  // conversation starts.
  token: async () => {
    const response = await fetch("/api/nuance-token", { method: "POST" });
    if (!response.ok) throw new Error(await response.text());
    return (await response.json()).token;
  },
});

conversation.onChange((event) => {
  // The persona's video and voice have arrived: play them.
  if (event.type === "tracks-changed") {
    conversation.avatar.videoTrack?.attach(video);
    conversation.avatar.audioTrack?.attach(audio);
  }
  // The persona never speaks first. Once it's in view, ask it to say hello.
  if (event.type === "avatar-presented") {
    void conversation.sendInterfaceEvent({
      type: "response.create",
      response: { instructions: "Greet the user and ask how you can help." },
    });
  }
  if (event.type === "session-ended") {
    transcript.textContent += `\n(Conversation over: ${event.reason})`;
  }
});

// Write down the persona's words as it speaks them.
conversation.onInterfaceEvent((event) => {
  if (event.type === "session.output_transcript.delta") {
    transcript.textContent += String(event.delta);
  }
});

// Browsers play sound only after a click, so start from the button.
document.querySelector("#start")?.addEventListener("click", () => {
  void conversation.connect();
});
document.querySelector("#hang-up")?.addEventListener("click", () => {
  void conversation.disconnect();
});
