import { TOTAL_FIELD_NOTES, type FieldNote } from '../domain';
import './FieldNoteToast.css';

export interface FieldNoteToastProps {
  note: FieldNote;
  seenCount: number;
  onDismiss: () => void;
  onOpenJournal: () => void;
}

export function FieldNoteToast({
  note,
  seenCount,
  onDismiss,
  onOpenJournal,
}: FieldNoteToastProps) {
  return (
    <aside
      key={note.id}
      className="field-note-toast"
      role="status"
      aria-live="polite"
      aria-label={`Field note: ${note.title}`}
    >
      <div className="field-note-toast-body">
        <span className="field-note-eyebrow">
          Field Note · {note.eyebrow}
        </span>
        <strong className="field-note-title">{note.title}</strong>
        <p className="field-note-summary">{note.summary}</p>
      </div>
      <div className="field-note-toast-actions">
        <button type="button" className="btn btn-ghost field-note-btn" onClick={onOpenJournal}>
          Journal ({seenCount}/{TOTAL_FIELD_NOTES})
        </button>
        <button
          type="button"
          className="btn btn-primary field-note-btn"
          onClick={onDismiss}
          aria-label="Dismiss field note"
        >
          Got it
        </button>
      </div>
    </aside>
  );
}
