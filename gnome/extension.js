import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { InfinityTokenTrackerIndicator } from './indicator.js';

export default class InfinityTokenTrackerExtension extends Extension {
  _indicator = null;

  enable() {
    this._indicator = new InfinityTokenTrackerIndicator(this);
    Main.panel.addToStatusArea('infinity-indicator', this._indicator);
  }

  disable() {
    this._indicator?.destroy();
    this._indicator = null;
  }
}
