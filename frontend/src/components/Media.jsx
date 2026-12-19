import { useState } from "react";

// Her recording: <audio> for voice notes, <video> for videos.
// `ref` is passed straight through (React 19) so parents can seek it.
export default function Media({ data, ref }) {
  const [broken, setBroken] = useState(false);
  const isAudio = data.contentType?.startsWith("audio/");

  if (broken) {
    return <p className="muted small media-gone">The recording has expired (we delete it after 7 days for privacy). The written recipe stays.</p>;
  }
  return isAudio ? (
    <audio ref={ref} src={data.videoUrl} controls onError={() => setBroken(true)} />
  ) : (
    <video ref={ref} src={data.videoUrl} controls playsInline onError={() => setBroken(true)} />
  );
}

// Jump a player to a moment (half a second early, so you hear the lead-in) and play.
export function seekTo(player, seconds) {
  if (!player || seconds == null) return;
  player.currentTime = Math.max(0, seconds - 0.5);
  player.play();
}
