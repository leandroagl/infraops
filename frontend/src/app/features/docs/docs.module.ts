import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MarkdownModule } from 'ngx-markdown';
import { MatButtonModule } from '@angular/material/button';

import { DocsRoutingModule } from './docs-routing.module';
import { DocsComponent } from './docs.component';

@NgModule({
  declarations: [DocsComponent],
  imports: [
    CommonModule,
    DocsRoutingModule,
    // forRoot acá (no en AppModule): ngx-markdown + marked quedan en el chunk lazy de /docs
    MarkdownModule.forRoot(),
    MatButtonModule,
  ],
})
export class DocsModule {}
