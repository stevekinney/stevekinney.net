<script lang="ts">
  import { copyText } from '$lib/experiments/copy-text';
  import { downloadText } from '$lib/experiments/download-text';
  import ExportBlock from '$lib/experiments/export-block.svelte';

  import type { ExportFile } from './skill-document';

  type Props = {
    file: ExportFile;
    disabled?: boolean;
  };

  const { file, disabled = false }: Props = $props();
</script>

<div data-testid="export-file">
  <ExportBlock
    fileName={file.fileName}
    path={file.path}
    text={file.text}
    {disabled}
    onDownload={() => downloadText(file.fileName, file.text, file.mediaType)}
    onCopy={() => copyText(file.text)}
  />
</div>
