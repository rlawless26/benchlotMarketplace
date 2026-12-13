import { guideCanonicalForQuery } from './searchGuideCanonical';

describe('guideCanonicalForQuery', () => {
  it('maps the drum sander queries to the guide, whatever the case or spacing', () => {
    expect(guideCanonicalForQuery('drum sander')).toBe('https://benchlot.com/guide/drum-sander');
    expect(guideCanonicalForQuery('  Drum   Sanders ')).toBe('https://benchlot.com/guide/drum-sander');
    expect(guideCanonicalForQuery('drum+sander')).toBe('https://benchlot.com/guide/drum-sander');
  });

  it('leaves every other query without a canonical', () => {
    expect(guideCanonicalForQuery('jet drum sander')).toBeUndefined();
    expect(guideCanonicalForQuery('')).toBeUndefined();
    expect(guideCanonicalForQuery(undefined)).toBeUndefined();
  });
});
