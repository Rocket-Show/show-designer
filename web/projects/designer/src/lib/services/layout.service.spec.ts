import { compactMediaQuery, LayoutService } from './layout.service';

describe('LayoutService', () => {
  beforeEach(() => {
    localStorage.removeItem('designerLayout');
  });

  afterEach(() => {
    localStorage.removeItem('designerLayout');
  });

  it('opens everything but the timeline at first, which shows its toolbar until a composition is added', () => {
    const service = new LayoutService();

    expect(service.folded).toEqual(['timeline']);
    expect(service.layout).toBe('default');

    // the same when the layout is picked again
    service.applyLayout('stage');
    service.applyLayout('default');
    expect(service.folded).toEqual(['timeline']);
  });

  it('folds and opens panels, and forgets the layout picked before', () => {
    const service = new LayoutService();
    let changes = 0;
    service.changed.subscribe(() => changes++);

    service.fold(['presets']);
    service.toggle('timeline');

    expect(service.isFolded('presets')).toBe(true);
    expect(service.isFolded('timeline')).toBe(false);
    expect(service.layout).toBeUndefined();
    expect(changes).toBe(2);

    service.toggle('timeline');
    expect(service.isFolded('timeline')).toBe(true);

    service.open(['presets', 'timeline']);

    expect(service.folded).toEqual([]);
  });

  it('folds a row, once all of its panels are folded', () => {
    const service = new LayoutService();

    service.fold(['editor', 'fixtures']);
    expect(service.isRowFolded(1)).toBe(false);

    service.fold(['master']);
    expect(service.isRowFolded(1)).toBe(true);
  });

  it('applies a layout with its folded panels', () => {
    const service = new LayoutService();
    service.fold(['scenes']);

    service.applyLayout('show');

    expect(service.layout).toBe('show');
    expect(service.isFolded('scenes')).toBe(false);
    expect(service.isRowFolded(1)).toBe(true);
    expect(service.isFolded('timeline')).toBe(false);
  });

  it('shares the room between the open panels only, and keeps the share of a folded one', () => {
    const service = new LayoutService();

    // scenes, presets and preview share 20 : 20 : 60. Without the presets: 25 : 75
    expect(service.getSizes(['scenes', 'preview'])).toEqual([25, 75]);

    // the scenes get half of the room they share with the preview
    service.resized(['scenes', 'preview'], [50, 50]);

    expect(service.getSizes(['scenes', 'preview'])).toEqual([50, 50]);
    expect(service.getSizes(['scenes', 'presets', 'preview'])).toEqual([40, 20, 40]);
  });

  it('keeps the layout for the next visit', () => {
    const service = new LayoutService();
    service.applyLayout('stage');
    service.resized(['scenes', 'preview'], [30, 70]);

    const next = new LayoutService();

    expect(next.folded).toEqual(service.folded);
    expect(next.getSizes(['scenes', 'preview'])).toEqual([30, 70]);
  });

  it('starts with the default layout, if the stored layout cannot be read', () => {
    localStorage.setItem('designerLayout', '{broken');

    expect(new LayoutService().folded).toEqual(['timeline']);
  });

  it('knows when the screen is as small as a phone, and when it no longer is', () => {
    let screenChanged: (event: Partial<MediaQueryListEvent>) => void;
    const matchMedia = spyOn(window, 'matchMedia').and.returnValue({
      matches: true,
      addEventListener: (type: string, listener: any) => (screenChanged = listener),
    } as any);

    const service = new LayoutService();
    let changes = 0;
    service.changed.subscribe(() => changes++);

    expect(matchMedia).toHaveBeenCalledWith(compactMediaQuery);
    expect(service.compact).toBe(true);

    // e.g. a tablet turned around
    screenChanged({ matches: false });

    expect(service.compact).toBe(false);
    expect(changes).toBe(1);
  });
});
