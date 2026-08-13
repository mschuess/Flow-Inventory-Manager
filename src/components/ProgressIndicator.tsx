import type { FlowInventoryProgress } from '../hooks/useFlowInventory';

interface ProgressIndicatorProps {
  progress: FlowInventoryProgress;
  resolving?: boolean;
  showDuplicateRecords?: boolean;
}

export default function ProgressIndicator({ progress, resolving = false, showDuplicateRecords = true }: ProgressIndicatorProps) {
  return (
    <div className="inventory-progress" role="status" aria-live="polite" aria-atomic="true">
      <div className="inventory-progress__track" aria-hidden="true"><span /></div>
      <strong>{resolving ? 'Resolving environment' : 'Loading cloud flows'}</strong>
      {!resolving ? (
        <>
          <dl>
            <div><dt>Pages loaded</dt><dd>{progress.pagesLoaded}</dd></div>
            <div><dt>Flows loaded</dt><dd>{progress.loadedFlows}</dd></div>
            <div><dt>Records received</dt><dd>{progress.receivedRecords}</dd></div>
            <div><dt>Skipped records</dt><dd>{progress.skippedRecords}</dd></div>
            {showDuplicateRecords ? <div><dt>Duplicate records</dt><dd>{progress.duplicateRecords}</dd></div> : null}
          </dl>
          <span>{progress.hasMore ? 'More pages are available.' : progress.pagesLoaded ? 'Final page reached.' : 'Waiting for the first page.'}</span>
        </>
      ) : null}
    </div>
  );
}
