import { Component } from '@angular/core';
import { AppHttpInterceptor } from './app-http-interceptor/app-http-interceptor';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  standalone: false,
})
export class AppComponent {
  // To debug
  public designerUniverses = JSON.parse(
    '[{"uuid":"f869189e-4068-4800-a61f-66a1499946fd","name":"DMX"},{"uuid":"363b72d6-f58f-4873-a98c-02fb49d01ed2","name":"Universe 2"},{"uuid":"204d88c6-8deb-4c03-9d5d-721693a9723b","name":"Universe 3"}]'
  );

  // The preview plays with the shared lighting engine (engine.wasm, see engine/build.sh). ?engine=typescript plays it with
  // the TypeScript engine of the designer instead, to compare the two while both exist. Without engine.wasm, or in a
  // browser which can't run it, the TypeScript engine plays anyway.
  public sharedEngine = new URLSearchParams(window.location.search).get('engine') !== 'typescript';

  // ?engine=shared offers to compare the shared engine with the TypeScript engine in the preview (a tool for the
  // developers of the engine)
  public engineComparison = new URLSearchParams(window.location.search).get('engine') === 'shared';

  constructor(public appHttpInterceptor: AppHttpInterceptor) {}
}
