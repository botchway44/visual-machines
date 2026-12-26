// Real weights: scripts/export_weights.py trains each machine with the article's own code (seed 1),
// and scripts/check-python.py --write stores them here, rounded to 6 decimals.

import type { TokenModel } from './types'
import data from './presets/attention.json'

const made = data as unknown as Record<string, TokenModel>

export const tokenPresets: TokenModel[] = [
  'transformer-answer', 'transformer-write', 'attention-who-chased', 'attention-four-heads', 'attention-by-hand',
].map((id) => made[id])
