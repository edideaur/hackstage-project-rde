import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {membersPath} from '../../quorum/navigation';

export default function MemberNotFound() {
  return (
    <EmptyState
      headingLevel={1}
      icon="search"
      title="Pagina nu există"
      description="Linkul poate fi vechi sau greșit. Întoarce-te la pagina principală și alege ce vrei să citești."
      actions={<Button label="Înapoi acasă" href={membersPath} />}
    />
  );
}
