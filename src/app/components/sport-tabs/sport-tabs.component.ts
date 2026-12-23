import {Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {TranslateModule} from '@ngx-translate/core';
import {SportGroup} from '../../types/sport-config';
import {SportViewService} from '../../services/sport-view.service';
import {IconComponent} from '../icon/icon.component';
import {sportIcon} from '../../utils/share-image';

/** Un onglet par sport affiché, puis le bouton qui ouvre leurs réglages */
@Component({
  selector: 'app-sport-tabs',
  standalone: true,
  imports: [TranslateModule, IconComponent],
  templateUrl: './sport-tabs.component.html',
  styleUrls: ['./sport-tabs.component.css']
})
export class SportTabsComponent {
  @Input() groups: SportGroup[] = [];
  @Input() selectedId: string | null = null;
  @Output() selectedIdChange = new EventEmitter<string>();

  readonly settingsOpen = inject(SportViewService).settingsOpen;
  readonly sportIcon = sportIcon;
}
