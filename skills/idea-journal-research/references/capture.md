# Capture and edit

`POST /ideas` requires only `title` and starts at `initial`. Derive a concise title locally from a link or quote and preserve the original in `sources`. For an existing Idea use `PATCH I`. See the [example capture](../assets/capture.json). Replace the illustrative text and quote with the user’s material.

- Use `summary` for the short description. Put detail in `description`, `problem`, `audience`, `solution`, `gap`, `differentiation`, `whyBuild`, `whyNotBuild`, `risks` and `notes` as appropriate. Leave unknowns open.
- `purpose` is an array drawn from `business`, `personal`, `learning`, `community`. Use `tagIds` for arbitrary labels. `priority` is `low`, `medium`, `high` or `urgent` (clear via PATCH with `null`). `favorite` is boolean.
- Tasks and implementation can accompany capture. Set `scores`, `reviewDate`, `primaryDemand` and `coverAttachmentId` in a subsequent PATCH. Change status through its dedicated operation.

## Choose an icon

Honor an explicit choice. On new captures choose a meaningful built-in `icon` when the subject is clear. Use `document` for a generic note or to reset. Omit `icon` on unrelated edits. Use exact lowercase IDs. A cover image is separate.

| Subject | Icon IDs |
| --- | --- |
| Ideas and experiments | `document` `book` `lightbulb` `flask` `puzzle` `rocket` `timer` |
| Software and devices | `terminal` `code` `laptop` `phone` `cloud` `database` `bot` `chip` `bug` `wifi` `tools` |
| Security | `shield` `lock` `key` |
| Organization and people | `calendar` `tasks` `folder` `mail` `chat` `people` `education` |
| Commerce and goals | `store` `cart` `wallet` `box` `chart` `target` `trend` `award` |
| Art and media | `palette` `music` `camera` `gamepad` `film` `microphone` `headphones` `writing` `photo` |
| Places and everyday life | `globe` `travel` `map` `leaf` `heart` `fitness` `coffee` `home` `sun` |
