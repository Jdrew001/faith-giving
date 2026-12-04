import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CookieService } from 'ngx-cookie-service';
import { DropdownModule } from 'primeng/dropdown';
import { GrowlService } from '../../core/growl.service';
import { GivingFlowService } from '../../core/services/giving-flow.service';
import { GivingFormService } from '../services/giving-form.service';
import { GivingService } from '../services/giving.service';
import { GivingDetailsComponent } from './giving-details.component';

describe('GivingDetailsComponent', () => {
  let fixture: ComponentFixture<GivingDetailsComponent>;
  let form: GivingFormService;
  let giving: GivingService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [GivingDetailsComponent],
      imports: [ReactiveFormsModule, DropdownModule, NoopAnimationsModule, HttpClientTestingModule],
      providers: [
        GivingFormService,
        GivingService,
        CookieService,
        { provide: GrowlService, useValue: { showErrorMessage: jest.fn() } },
      ],
    }).compileComponents();
    form = TestBed.inject(GivingFormService);
    giving = TestBed.inject(GivingService);
    giving.categories = [{ id: 7, label: 'Other', activeInd: 'A', disabled: false }];
    form.createGivingForm();
    fixture = TestBed.createComponent(GivingDetailsComponent);
    fixture.detectChanges();
  });

  function loadProjects(projectId: string | null) {
    const flow = TestBed.inject(GivingFlowService);
    flow.projectsMode = true;
    flow.prefillProjectId = projectId;
    form.createGivingForm(true);
    fixture.componentInstance.projectsMode = true;
    giving.getCategoryReferenceData(true);
    TestBed.inject(HttpTestingController)
      .expectOne(request => request.params.get('projects') === 'true')
      .flush([
        { id: 8, label: 'Guatemalan Church', activeInd: 'A', disabled: false },
        { id: 20, label: 'Food Pantry', activeInd: 'A', disabled: false },
      ]);
    fixture.detectChanges();
  }

  it('shows the description input for an Other offering and binds it to the gift', () => {
    fixture.componentInstance.addOffering();
    form.offerings.at(0).patchValue({ amount: '$25.00', category: 7 });
    fixture.componentInstance.formSubmitted = true;
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('#offering-description-0')
    ).toBeTruthy();
    form.offerings.at(0).patchValue({ other: 'Building fund' });
    fixture.detectChanges();
    expect(form.offerings.at(0).get('other')?.value).toBe('Building fund');
  });

  it('locks the linked project without a dropdown and keeps the gift amount editable', () => {
    loadProjects('8');
    const project = fixture.nativeElement.querySelector('#project-choice-0') as HTMLInputElement;
    expect(project.value).toBe('Guatemalan Church');
    expect(project.readOnly).toBe(true);
    expect(fixture.nativeElement.querySelector('p-dropdown')).toBeNull();
    expect(fixture.nativeElement.querySelector('.project-remove')).toBeNull();

    const amount = fixture.nativeElement.querySelector('#project-amount-0') as HTMLInputElement;
    amount.value = '$25.00';
    amount.dispatchEvent(new Event('input'));
    expect(form.offerings.at(0).value).toMatchObject({ category: 8, amount: '$25.00' });

    fixture.nativeElement.querySelector('.project-add').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.project-gift-locked p-dropdown')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('p-dropdown')).toHaveLength(1);
  });

  it.each([null, '999'])('shows the dropdown for an unlinked project ID %s', projectId => {
    loadProjects(projectId);
    expect(fixture.nativeElement.querySelector('p-dropdown .p-dropdown-trigger')).toBeTruthy();
    expect(form.offerings.at(0).get('category').value).toBeNull();
  });
});
