import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';

async function start() {
  const platform = platformBrowserDynamic();
  if (/^\/give\/admin\/?$/.test(window.location.pathname)) {
    const { AdminModule } = await import('./app/admin/admin.module');
    return platform.bootstrapModule(AdminModule);
  }
  return platform.bootstrapModule(AppModule);
}

start().catch((err) => console.error(err));
