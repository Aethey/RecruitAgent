// Plays a sound that is already here: a recording of the user's, or something read before.
import type { Playback } from "./player.tsx";

export async function playBlob(blob: Blob): Promise<Playback> {
  const url = URL.createObjectURL(blob), audio = new Audio(url);
  let finished!: () => void;
  const done = new Promise<void>((resolve) => { finished = resolve; });
  const stop = () => { audio.pause(); audio.removeAttribute("src"); URL.revokeObjectURL(url); finished(); };
  audio.onended = stop;
  audio.onerror = stop;
  try { await audio.play(); } catch (error) { stop(); throw error; }
  return { pause: () => audio.pause(), resume: () => void audio.play().catch(stop), stop, done };
}
