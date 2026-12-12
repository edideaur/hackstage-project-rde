import {Button} from '@astryxdesign/core/Button';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {Heading, Text} from '@astryxdesign/core/Text';
import type {ReactNode} from 'react';
import {useLocation} from 'react-router';
import {isLanguage, languageNames, languages, type Language} from '../i18n/core';
import {useCopy} from '../i18n/provider';
import {privacyPath} from '../quorum/navigation';
import {usePageEntrance} from '../use-page-entrance';
import {memberPaths} from './navigation';

export function MemberPage({
  eyebrow,
  title,
  description,
  actions,
  backHref,
  backLabel,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
}) {
  const copy = useCopy();
  const {pathname} = useLocation();
  const pageRef = usePageEntrance(pathname);
  return (
    <VStack ref={pageRef} gap={8} width="100%" maxWidth={900} hAlign="start">
      <VStack gap={3} width="100%" maxWidth={720} hAlign="start">
        {backHref && <Button label={backLabel ?? copy.t('common.back')} variant="secondary" size="sm" href={backHref} />}
        <Text type="label" color="accent">{eyebrow}</Text>
        <Heading level={1} type="display-2" textWrap="balance">{title}</Heading>
        {description && <Text as="p" color="secondary" size="lg">{description}</Text>}
        {actions && <HStack gap={2} wrap="wrap">{actions}</HStack>}
      </VStack>
      {children}
    </VStack>
  );
}

export function SectionHeading({title, description, action}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <HStack gap={4} wrap="wrap" vAlign="center" hAlign="between" width="100%">
      <VStack gap={1} hAlign="start" maxWidth={620}>
        <Heading level={2}>{title}</Heading>
        {description && <Text as="p" color="secondary">{description}</Text>}
      </VStack>
      {action}
    </HStack>
  );
}

export function MetaRow({items}: {items: Array<{label: string; value: string}>}) {
  return (
    <HStack gap={6} wrap="wrap">
      {items.map(item => (
        <VStack key={item.label} gap={0.5} hAlign="start">
          <Text type="label" color="secondary">{item.label}</Text>
          <Text weight="medium">{item.value}</Text>
        </VStack>
      ))}
    </HStack>
  );
}

/** Language choice lives in the member menu on every screen, signed in or not. */
export function LanguageSelect({language, onChange}: {
  language: Language;
  onChange: (language: Language) => Promise<void>;
}) {
  const copy = useCopy();
  return (
    <Selector
      label={copy.t('app.language')}
      size="sm"
      width="100%"
      value={language}
      options={languages.map(value => ({value, label: languageNames[value]}))}
      onChange={value => {
        if (isLanguage(value) && value !== language) void onChange(value).catch(() => {});
      }}
    />
  );
}

// Shared across every member screen through the MembersApp shell.
export function MemberFooter() {
  const copy = useCopy();
  return (
    <HStack gap={4} wrap="wrap" hAlign="between" vAlign="center" width="100%">
      <VStack gap={0.5} hAlign="start">
        <Text type="label" color="secondary">{copy.t('footer.prototype')}</Text>
        <Text type="supporting" color="secondary">{copy.t('footer.noVotes')}</Text>
      </VStack>
      <HStack gap={4} wrap="wrap">
        <Link href={privacyPath}>{copy.t('common.privacyNotice')}</Link>
        <Link href={memberPaths.privacyEn}>{copy.t('footer.privacyEn')}</Link>
        <Link href={memberPaths.cookiePolicy}>{copy.t('footer.cookiePolicy')}</Link>
        <Link href={memberPaths.join}>{copy.t('footer.myData')}</Link>
      </HStack>
    </HStack>
  );
}
