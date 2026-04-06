import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

const APP_SHORT_NAME = 'Memory Archive';

@Injectable()
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(_snapshot: RouterStateSnapshot): void {
    this.title.setTitle(APP_SHORT_NAME);
  }
}
