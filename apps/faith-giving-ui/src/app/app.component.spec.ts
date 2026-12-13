import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommonModule, Location } from '@angular/common';
import { GivingFlowService } from './core/services/giving-flow.service';

import { AppComponent } from './app.component';

describe('AppComponent', () => {
  const location = { replaceState: jest.fn() };

  beforeEach(async () => {
    location.replaceState.mockClear();
    await TestBed.configureTestingModule({
      imports: [CommonModule],
      declarations: [AppComponent],
      providers: [{ provide: Location, useValue: location }],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  it('creates the app with the primary theme without flag configuration', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.title).toEqual('faith-giving-ui');
    expect(fixture.nativeElement.classList.contains('redesign')).toBe(true);
  });

  afterEach(() => window.history.replaceState(null, '', '/'));

  it('replaces old entry paths and consumes guest prefills without creating another URL', () => {
    window.history.replaceState(
      null,
      '',
      '/give/give?guest=true&phone=5555550100&projectId=8'
    );
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const flow = TestBed.inject(GivingFlowService);
    expect(location.replaceState).toHaveBeenCalledWith('/', '');
    expect(flow.view).toBe('giving');
    expect(flow.isGuest).toBe(true);
    expect(flow.prefillPhone).toBe('5555550100');
    expect(flow.prefillProjectId).toBeNull();
  });

  it.each([null, '8'])('opens giving directly and keeps projectId %s', projectId => {
    const projectQuery = projectId ? `projects=true&projectId=${projectId}` : 'projects=true';
    window.history.replaceState(null, '', `/give/?${projectQuery}`);
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const flow = TestBed.inject(GivingFlowService);
    expect(location.replaceState).toHaveBeenCalledWith('/', projectQuery);
    expect(flow.projectsMode).toBe(true);
    expect(fixture.nativeElement.querySelector('faith-giving-giving')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('faith-giving-sign-in')).toBeNull();
    flow.showSignIn();
    flow.showGiving();
    expect(flow.projectsMode).toBe(true);
    expect(flow.prefillProjectId).toBe(projectId);
  });

  it('shows sign-in for standard giving without a What’s New dialog', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('faith-giving-sign-in')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-whats-new-dialog')).toBeNull();
  });
});
