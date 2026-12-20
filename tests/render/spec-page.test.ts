import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../../src/config';
import { profileRows } from '../../src/profile/profiler';
import { buildFileSpec } from '../../src/spec/build';
import { editField } from '../../src/spec/edit';
import { fileTitle, parentTitle, renderFilePage, renderParentPage } from '../../src/render/spec-page';
import { COLOURS } from '../../src/render/storage';
import { demoFeed } from '../helpers/demo';
import { detectRelationships } from '../../src/rules/relationships';

const spec = () => buildFileSpec(profileRows('customers.csv', [['cust_id', 'email', '<b>x</b>'], ['C1', 'a@x.io', '1'], ['C2', 'b@x.io', '2']]), defaultConfig);

describe('renderFilePage', () => {
  it('is deterministic for the same spec', () => {
    expect(renderFilePage('Retail', spec())).toBe(renderFilePage('Retail', spec()));
  });

  it('colours cells by source and escapes data', () => {
    const html = renderFilePage('Retail', spec());
    expect(html).toContain(`data-highlight-colour="${COLOURS.grey}"><p><code>customer_id</code>`); // derived
    expect(html).toContain(`data-highlight-colour="${COLOURS.yellow}"><p>TBD</p>`); // description tbd
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });

  it('shows reviewer values without colour', () => {
    const edited = editField(spec(), 'cust_id', 'description', 'Customer identifier');
    expect(renderFilePage('Retail', edited)).toContain('<td><p>Customer identifier</p></td>');
  });
});

describe('renderParentPage', () => {
  it('summarises files and lists children', () => {
    const html = renderParentPage('Retail', [spec()]);
    expect(html).toContain('ac:name="children"');
    expect(html).toContain('<code>customers.csv</code>');
  });

  it('builds titles', () => {
    expect(parentTitle('Retail')).toBe('Retail: Feed Spec');
    expect(fileTitle('Retail', spec())).toBe('Retail: customers');
  });
});

describe('delivery link', () => {
  it('links the epic from the parent page, and only http(s) URLs', () => {
    expect(renderParentPage('Retail', [spec()], { delivery: { epicKey: 'SSD-1', epicUrl: 'https://x/browse/SSD-1' } })).toContain('<a href="https://x/browse/SSD-1">SSD-1</a>');
    expect(renderParentPage('Retail', [spec()], { delivery: { epicKey: 'SSD-1', epicUrl: 'javascript:alert(1)' } })).not.toContain('javascript:');
  });
});

describe('renderFilePage sign-off', () => {
  it('shows the status macro, reviewer and requested changes, escaped', () => {
    const html = renderFilePage('Retail', spec(), { state: 'changes-requested', reviewer: 'Dana <owner>', note: 'Fix <b>', changed: false });
    expect(html).toContain('<ac:parameter ac:name="colour">Yellow</ac:parameter><ac:parameter ac:name="title">CHANGES REQUESTED</ac:parameter>');
    expect(html).toContain('Reviewer: Dana &lt;owner&gt;');
    expect(html).toContain('Changes requested: Fix &lt;b&gt;');
    expect(renderFilePage('Retail', spec())).toContain('<ac:parameter ac:name="title">DRAFT</ac:parameter>');
    expect(renderFilePage('Retail', spec(), { state: 'approved', reviewer: 'D', changed: true })).toContain('changed after it was approved');
  });
});

describe('agent notes on published pages (F8/F9)', () => {
  const fs = demoFeed();
  const rels = detectRelationships(fs);
  it('adds a Link Scout note column only when a note is accepted', () => {
    expect(renderParentPage('Retail', fs, { relationships: rels })).not.toContain('Link Scout note');
    const html = renderParentPage('Retail', fs, { relationships: rels, relationshipNotes: { [rels[0]?.id ?? '']: 'Looks <real>' } });
    expect(html).toContain('Link Scout note');
    expect(html).toContain('Looks &lt;real&gt;');
  });
  it('adds review notes to the file page only when there are some', () => {
    const spec = fs[0];
    if (!spec) throw new Error('no spec');
    expect(renderFilePage('Retail', spec)).not.toContain('Review notes');
    expect(renderFilePage('Retail', spec, undefined, ['[info] open_dt: vague'])).toContain('Review notes');
  });
});
