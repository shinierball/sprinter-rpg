/** The text of the Prize Writer windows: `COG.PrizeWriter.<key>`, with `{name}` data when given. */
import { localiseKey } from '../utils/lang-text.mjs';

export function prizeWriterText(key, data) {
  return localiseKey(`COG.PrizeWriter.${key}`, data);
}
