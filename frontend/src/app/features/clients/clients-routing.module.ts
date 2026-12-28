import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ClientsListComponent } from './clients-list/clients-list.component';

const routes: Routes = [
  { path: '', component: ClientsListComponent },
  // El detalle es el drawer de la lista: los links viejos a /clients/:id vuelven a la lista.
  { path: '**', redirectTo: '' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ClientsRoutingModule {}
