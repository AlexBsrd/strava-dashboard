import {Injectable, signal} from '@angular/core';

const SPORT_KEY = 'dashboard_sport';

/** État d'affichage des sports partagé entre les pages : onglet ouvert et panneau de réglages */
@Injectable({providedIn: 'root'})
export class SportViewService {
  /** Panneau de réglages des sports */
  readonly settingsOpen = signal(false);

  /** Dernier onglet ouvert, commun à l'accueil et à la comparaison */
  get selectedSport(): string | null {
    return localStorage.getItem(SPORT_KEY);
  }

  set selectedSport(groupId: string) {
    localStorage.setItem(SPORT_KEY, groupId);
  }
}
