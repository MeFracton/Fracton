import { ArrowLeft } from 'lucide-react';
import NativeWorkspace from './NativeWorkspace';
import { PageHeading } from './primitives';

export default function JournalStatsWorkspace() {
 return <>
  <PageHeading
   title="Stats"
   description="See consumption, spending, and tolerance together."
   actions={<a className="dv2-button dv2-button-primary" href="/journal/"><ArrowLeft size={16} />Back to journal</a>}
  />
  <NativeWorkspace kind="journal-stats" />
 </>;
}
