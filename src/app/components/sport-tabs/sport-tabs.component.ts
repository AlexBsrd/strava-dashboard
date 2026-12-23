import {Component, EventEmitter, Input, Output} from '@angular/core';
import {TranslateModule} from '@ngx-translate/core';
import {SportGroup} from '../../types/sport-config';
import {IconComponent} from '../icon/icon.component';
import {sportIcon} from '../../utils/share-image';

/** Un onglet par sport affiché */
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

  readonly sportIcon = sportIcon;
}
