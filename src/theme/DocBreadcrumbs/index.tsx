import React, { type ReactNode } from 'react';
import DocBreadcrumbs from '@theme-original/DocBreadcrumbs';
import AIToolsDropdown from '@site/src/components/AIToolsDropdown';
import styles from './styles.module.css';

export default function DocBreadcrumbsWrapper(): ReactNode {
  return (
    <div className={styles.breadcrumbRow}>
      <div className={styles.breadcrumbWrap}>
        <DocBreadcrumbs />
      </div>
      <AIToolsDropdown />
    </div>
  );
}
