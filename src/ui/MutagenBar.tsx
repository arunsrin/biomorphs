import {
  GENE_PIN_LOCI,
  getPinTradeOffSummary,
  MAX_PINNED_GENES,
  TARGETED_MUTAGENS,
  type GenePinId,
  type TargetedMutagenId,
} from '../domain';
import './MutagenBar.css';

export interface MutagenBarProps {
  pinnedGenes: readonly GenePinId[];
  mutagen: TargetedMutagenId;
  disabled?: boolean;
  disabledReason?: string;
  onTogglePin: (id: GenePinId) => void;
  onChangeMutagen: (id: TargetedMutagenId) => void;
}

export function MutagenBar({
  pinnedGenes,
  mutagen,
  disabled = false,
  disabledReason,
  onTogglePin,
  onChangeMutagen,
}: MutagenBarProps) {
  const summary = getPinTradeOffSummary(pinnedGenes, mutagen);
  const atCap = pinnedGenes.length >= MAX_PINNED_GENES;

  return (
    <div
      className={`mutagen-bar ${disabled ? 'is-disabled' : ''}`}
      role="region"
      aria-label="Gene pinning and targeted mutagens"
    >
      <div className="mutagen-controls">
        <div className="mutagen-pin-group" role="group" aria-label="Lock traits during breeding">
          <span className="mutagen-label">
            Pin Traits ({pinnedGenes.length}/{MAX_PINNED_GENES})
          </span>
          {GENE_PIN_LOCI.map((locus) => {
            const isPinned = pinnedGenes.includes(locus.id);
            const pinDisabled = disabled || (!isPinned && atCap);
            return (
              <button
                key={locus.id}
                type="button"
                aria-pressed={isPinned}
                disabled={pinDisabled}
                className={`mutagen-pin-btn ${isPinned ? 'is-pinned' : ''}`}
                title={
                  !isPinned && atCap
                    ? `Maximum ${MAX_PINNED_GENES} traits can be locked at once`
                    : `${locus.label}: ${locus.description}`
                }
                onClick={() => onTogglePin(locus.id)}
              >
                {isPinned && <span aria-hidden="true">🔒 </span>}
                {locus.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="mutagen-select-wrap">
          <label className="mutagen-label" htmlFor="targeted-mutagen-select">
            Mutagen
          </label>
          <select
            id="targeted-mutagen-select"
            className="mutagen-select"
            value={mutagen}
            disabled={disabled}
            onChange={(event) => onChangeMutagen(event.target.value as TargetedMutagenId)}
          >
            {TARGETED_MUTAGENS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mutagen-tradeoff-row">
        {!disabled && summary.spilloverLevel === 'mild' && (
          <span className="mutagen-pill is-mild">Mild spillover</span>
        )}
        {!disabled && summary.spilloverLevel === 'high' && (
          <span className="mutagen-pill is-high">High spillover</span>
        )}
        <span>{disabled && disabledReason ? disabledReason : summary.note}</span>
      </div>
    </div>
  );
}
