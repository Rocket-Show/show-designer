import { CompositionMarker } from './composition-marker';
import { readProjectNumber } from './project-number';
import { ScenePlaybackRegion } from './scene-playback-region';
import { Track } from './track';

// A number of beats of a time signature as a whole number of at least 1, nothing for none
export function wholeBeats(value: number): number {
  return typeof value === 'number' && isFinite(value) ? Math.max(1, Math.round(value)) : value;
}

// Whether a composition plays at a tempo of its own (see Composition.ownTempo): the ones saved before it could follow
// the project, and the ones which don't say, do
export function hasOwnTempo(composition: Composition): boolean {
  return !!composition && composition.ownTempo !== false;
}

export class Composition {
  public uuid: string;
  public name: string;

  // audio: the timeline runs along the audio file. none: it runs on its own clock, and the
  // composition lasts until its last scene has ended (see getClipsEndMillis).
  public syncType = 'audio';

  public audioFileName: string;
  public audioFileInLibrary = false;

  public beatsPerMinute = 120;

  // The composition plays at a tempo of its own (beatsPerMinute), else at the one of the project. beatsPerMinute then
  // holds a copy of the tempo of the project (see TimelineService.setBeatsPerMinute), which is all the hosts and the
  // lighting engine read.
  public ownTempo = true;
  public timeSignatureUpper = 4;
  public timeSignatureLower = 4;

  public snapToGrid = true;

  public tempoGuessed = false;

  // time based or musical
  public gridType = 'musical';
  public gridOffsetMillis = 0;

  // 1/1, 1/2, 1/4, 1/8, etc.
  public gridResolution = 1;

  // not used anymore: without an audio file, the composition lasts as long as its scenes
  public durationMillis = 0;

  // the labels and the hold points on the timeline (see CompositionMarker), in no particular order
  public markers: CompositionMarker[] = [];

  // the lanes of the timeline, the topmost first. Where the clips of two tracks overlap,
  // the one higher up is on top.
  public tracks: Track[] = [];

  // Regions, where the scene will be played (the clips on the tracks)
  public scenePlaybackRegions: ScenePlaybackRegion[] = [];

  constructor(data?: any) {
    if (!data) {
      return;
    }

    this.uuid = data.uuid;
    this.name = data.name;
    // the compositions saved before there was a choice all played along an audio file
    this.syncType = data.syncType || 'audio';
    this.audioFileName = data.audioFileName;
    this.audioFileInLibrary = data.audioFileInLibrary;
    // a composition saved without a tempo (or with none above 0) plays at 120, like the engine plays it
    const beatsPerMinute = readProjectNumber(data.beatsPerMinute);
    this.beatsPerMinute = beatsPerMinute > 0 ? beatsPerMinute : 120;
    // the compositions saved before there was a choice played at a tempo of their own
    this.ownTempo = data.ownTempo !== false;
    // a time signature counts whole beats (the lighting engine refuses any other one): a fraction typed in earlier is
    // rounded
    this.timeSignatureUpper = wholeBeats(readProjectNumber(data.timeSignatureUpper));
    this.timeSignatureLower = wholeBeats(readProjectNumber(data.timeSignatureLower));
    this.snapToGrid = data.snapToGrid;

    // never guess again (and overwrite), when a composition is loaded
    this.tempoGuessed = true;

    this.gridType = data.gridType;
    this.gridOffsetMillis = readProjectNumber(data.gridOffsetMillis);
    this.gridResolution = readProjectNumber(data.gridResolution);
    this.durationMillis = readProjectNumber(data.durationMillis);

    if (Array.isArray(data.markers)) {
      this.markers = data.markers.map((marker: any) => new CompositionMarker(marker));
    }

    if (data.tracks) {
      for (const track of data.tracks) {
        this.tracks.push(new Track(track));
      }
    }

    if (data.scenePlaybackRegions) {
      for (const scenePlaybackRegion of data.scenePlaybackRegions) {
        this.scenePlaybackRegions.push(new ScenePlaybackRegion(scenePlaybackRegion));
      }
    }
  }
}
