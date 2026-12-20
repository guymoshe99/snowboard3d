const BASE = "https://d8j0ntlcm91z4.cloudfront.net/user_3JwsN5BMY5fLQjgFa3aGfvTbRnz/";

export const CLIPS = {
  intro: `${BASE}hf_20261220_134713_1addaeec-dcf1-4ddc-8bbc-e443246f63ba.mp4`,
  run1: `${BASE}hf_20261220_134712_f7d8cd2c-daf2-4b7a-baae-4f6bc1d12be5.mp4`,
  left: `${BASE}hf_20261220_134712_74b2dc02-aed2-45de-94b7-42335c3be024.mp4`,
  right: `${BASE}hf_20261220_134712_dc749256-0a4e-4d34-b75b-ecd227ba0c5f.mp4`,
  gates: `${BASE}hf_20261220_134719_0e988da6-56e2-4a89-a765-09bad11a8acd.mp4`,
  jump: `${BASE}hf_20261220_134712_88c48d88-531a-429e-bdf8-cbf4e7cab0e5.mp4`,
  fall: `${BASE}hf_20261220_134712_a597694b-1d76-4367-bf30-e01a06975a16.mp4`,
  getup: `${BASE}hf_20261220_134712_ffce9ffe-66e1-4308-bc29-e105b8bc15f5.mp4`,
  finish: `${BASE}hf_20261220_134714_d3fe81ab-2b9f-4ffa-b10a-addde9213935.mp4`,
  steady: `${BASE}hf_20261220_134712_883f3665-b9a5-4586-ba1a-a9fdfb458ca2.mp4`,
} as const;

export type ClipKey = keyof typeof CLIPS;

/** Buffering order: the clips the player sees first come first. */
export const CLIP_ORDER: readonly ClipKey[] = [
  "intro",
  "run1",
  "right",
  "fall",
  "getup",
  "left",
  "steady",
  "gates",
  "jump",
  "finish",
];
