import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {useCopy} from '../../i18n/provider';
import {membersPath} from '../../quorum/navigation';
import {usePageEntrance} from '../../use-page-entrance';

export default function MemberNotFound() {
  const copy = useCopy();
  const pageRef = usePageEntrance<HTMLDivElement>();
  return (
    <EmptyState
      ref={pageRef}
      headingLevel={1}
      icon="search"
      title={copy.t('notFound.title')}
      description={copy.t('notFound.description')}
      actions={<Button label={copy.t('notFound.back')} href={membersPath} />}
    />
  );
}
