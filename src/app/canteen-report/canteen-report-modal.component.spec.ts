import { HttpClient } from '@angular/common/http';
import { ModalController } from '@ionic/angular';
import { of, Subject, throwError } from 'rxjs';
import { CanteenReportModalComponent } from './canteen-report-modal.component';

describe('CanteenReportModalComponent', () => {
  const url = 'https://refezione-be.vercel.app/api/canteen-reports';
  let post: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let setSending: jasmine.Spy;
  let modal: CanteenReportModalComponent;

  beforeEach(() => {
    post = jasmine.createSpy('post');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    setSending = jasmine.createSpy('setSending');
    modal = new CanteenReportModalComponent({ post } as unknown as HttpClient, { dismiss } as unknown as ModalController);
    modal.canteenId = 12;
    modal.title = 'Mensa Uno-02/01/2027';
    modal.message = 'Correggere il menu.';
    modal.setSending = setSending;
  });

  it('keeps entered values and reuses the request ID after a failed submission', async () => {
    modal.signature = 'Mario Rossi';
    post.and.returnValue(throwError(() => new Error('Offline')));
    await modal.submit();

    expect(dismiss).not.toHaveBeenCalled();
    expect(modal.error).toContain('Riprova');
    expect(modal.message).toBe('Correggere il menu.');
    expect(modal.title).toBe('Mensa Uno-02/01/2027');
    expect(modal.signature).toBe('Mario Rossi');
    expect(modal.sending).toBeFalse();

    const requestId = post.calls.first().args[1].requestId;
    expect(requestId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    post.and.returnValue(of({ status: 'accepted' }));
    await modal.submit();

    expect(post.calls.mostRecent().args.slice(0, 2)).toEqual([
      url, { canteenId: 12, title: modal.title, message: modal.message, signature: modal.signature, requestId }
    ]);
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'sent');
  });

  it('uses a new request ID when the report changes after a failed submission', async () => {
    post.and.returnValue(throwError(() => new Error('Offline')));
    await modal.submit();
    modal.message = 'Testo aggiornato.';
    await modal.submit();

    const updatedReport = post.calls.mostRecent().args[1];
    expect(updatedReport.message).toBe('Testo aggiornato.');
    expect(updatedReport.signature).toBeUndefined();
    expect(updatedReport.requestId).not.toBe(post.calls.first().args[1].requestId);
  });

  it('requires explicit acceptance before closing the form', async () => {
    post.and.returnValue(of({}));
    await modal.submit();
    expect(dismiss).not.toHaveBeenCalled();
    expect(modal.error).toContain('Riprova');
  });

  it('sends the selected menu date and food even when the title has changed', async () => {
    post.and.returnValue(of({ status: 'accepted' }));
    modal.menuDate = '2027-01-02';
    modal.food = 'Verdure '.repeat(70);
    modal.title = 'Titolo personalizzato';
    await modal.submit();

    expect(post.calls.first().args[1]).toEqual(jasmine.objectContaining({
      title: 'Titolo personalizzato',
      menuDate: '2027-01-02',
      food: modal.food.slice(0, 500)
    }));
  });

  it('skips blank reports and repeated submissions while a request is pending', async () => {
    const pending = new Subject<unknown>();
    post.and.returnValue(pending);
    modal.message = ' ';
    await modal.submit();
    expect(post).not.toHaveBeenCalled();

    modal.message = 'Correggere il menu.';
    const completed = modal.submit();
    await modal.submit();
    expect(post.calls.count()).toBe(1);
    expect(setSending).toHaveBeenCalledOnceWith(true);

    pending.next({ status: 'accepted' });
    await completed;
    expect(setSending).toHaveBeenCalledWith(false);
  });
});
