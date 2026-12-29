import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from '../../components/MarkdownView.tsx';

describe('MarkdownView GFM tables', () => {
  it('parses pipe tables with header, separator, and rows', () => {
    const md = `Here's your **Thursday**:

| Time | What |
| --- | --- |
| 09:30 | Design review |
| 13:00 | Lunch with Sam |

Quiet afternoon.`;

    const blocks = parseMarkdownBlocks(md);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toEqual({ type: 'paragraph', text: "Here's your **Thursday**:" });
    expect(blocks[1]).toEqual({
      type: 'table',
      headers: ['Time', 'What'],
      rows: [
        ['09:30', 'Design review'],
        ['13:00', 'Lunch with Sam'],
      ],
    });
    expect(blocks[2]).toEqual({ type: 'paragraph', text: 'Quiet afternoon.' });
  });
});
