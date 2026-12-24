/** Short messages that pop up and fade away ("Saved!", "Link copied"). */

export type ToastKind = 'info' | 'ok' | 'warn' | 'error';

/** A button on a toast, like "Undo". */
export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  action?: ToastAction;
}

class Toasts {
  list = $state<Toast[]>([]);
  private next = 1;

  /** Returns its id, to take it away early. */
  show(text: string, kind: ToastKind = 'info', ms = 3500, action?: ToastAction): number {
    const t: Toast = { id: this.next++, text, kind, ...(action ? { action } : {}) };
    this.list = [...this.list.slice(-3), t];
    setTimeout(() => this.dismiss(t.id), ms);
    return t.id;
  }

  dismiss(id: number): void {
    this.list = this.list.filter((t) => t.id !== id);
  }
}

export const toasts = new Toasts();
export const toast = (text: string, kind: ToastKind = 'info', ms?: number, action?: ToastAction) =>
  toasts.show(text, kind, ms, action);
