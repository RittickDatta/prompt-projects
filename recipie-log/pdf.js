function createPdfCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  return canvas;
}

function encodePdfCanvas(canvas) {
  const jpeg = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  return Uint8Array.from(atob(jpeg), char => char.charCodeAt(0));
}

function drawRecipe(recipe, metadata) {
  const canvas = createPdfCanvas();
  const ctx = canvas.getContext('2d');
  const width = 510;
  const lines = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let y = 0;

  function paragraph(text, font, color, height, indent = 0) {
    ctx.font = font;
    for (const part of text.split(/\r?\n/)) {
      let line = '';
      const addLine = () => {
        lines.push({ text: line.trimEnd(), font, color, x: indent, y });
        y += height;
        line = '';
      };
      for (const word of part.split(/\s+/)) {
        if (line && ctx.measureText(line + word).width > width - indent) addLine();
        if (ctx.measureText(word).width > width - indent) {
          for (const { segment } of segmenter.segment(word)) {
            if (line && ctx.measureText(line + segment).width > width - indent) addLine();
            line += segment;
          }
        } else {
          line += word;
        }
        line += ' ';
      }
      addLine();
    }
  }

  paragraph(recipe.title, 'bold 32px Georgia', '#24251e', 38);
  const meta = metadata(recipe);
  if (meta) paragraph(meta, '13px sans-serif', '#4b6340', 20);
  if (recipe.description) {
    y += 9;
    paragraph(recipe.description, '14px sans-serif', '#33352d', 20);
  }
  for (const [heading, items, numbered] of [
    ['Ingredients', recipe.ingredients, false],
    ['Steps', recipe.steps, true]
  ]) {
    y += 16;
    paragraph(heading, 'bold 21px Georgia', '#35482e', 29);
    items.forEach((item, index) => {
      const marker = numbered ? (index + 1) + '.' : '•';
      lines.push({ text: marker, font: 'bold 14px sans-serif', color: '#35482e', x: 0, y });
      paragraph(item, '14px sans-serif', '#24251e', 20, 30);
      y += 3;
    });
  }

  ctx.scale(2, 2);
  ctx.fillStyle = '#fffefa';
  ctx.fillRect(0, 0, 595, 842);
  ctx.fillStyle = '#35482e';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('RECIPIE LOG', 42, 49);
  ctx.fillRect(42, 62, 510, 1);
  ctx.translate(42, 85);
  const scale = Math.min(1, 711 / y);
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';
  for (const line of lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, line.x, line.y);
  }
  return encodePdfCanvas(canvas);
}

function drawRecipeIndex(entries) {
  const canvas = createPdfCanvas();
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#fffefa';
  ctx.fillRect(0, 0, 595, 842);
  ctx.fillStyle = '#35482e';
  ctx.font = 'bold 32px Georgia';
  ctx.fillText('Recipe index', 42, 74);
  ctx.font = '14px sans-serif';
  ctx.fillText('Select a recipe to jump to its page.', 42, 102);
  ctx.font = '16px sans-serif';

  const links = entries.map(({ title, pageNumber }, index) => {
    const top = 124 + index * 28;
    ctx.fillStyle = '#dfded2';
    ctx.fillRect(42, top, 510, 1);
    ctx.fillStyle = '#35482e';
    ctx.textAlign = 'left';
    ctx.fillText(title, 42, top + 19, 450);
    ctx.textAlign = 'right';
    ctx.fillText(String(pageNumber), 552, top + 19);
    return { pageNumber, rect: [42, 842 - top - 28, 552, 842 - top] };
  });
  return { jpeg: encodePdfCanvas(canvas), links };
}

function makeRecipePdf(recipes, metadata) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let length = 0;
  function write(value) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    chunks.push(bytes);
    length += bytes.length;
  }
  function object(id, body, stream) {
    offsets[id] = length;
    write(id + ' 0 obj\n' + body);
    if (stream) {
      write('\nstream\n');
      write(stream);
      write('\nendstream');
    }
    write('\nendobj\n');
  }

  write('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const entriesPerIndexPage = 24;
  const indexPageCount = recipes.length > 1 ? Math.ceil(recipes.length / entriesPerIndexPage) : 0;
  const pageCount = indexPageCount + recipes.length;
  const pageId = pageNumber => 3 + (pageNumber - 1) * 3;
  const kids = Array.from({ length: pageCount }, (_, index) => pageId(index + 1) + ' 0 R').join(' ');
  object(2, '<< /Type /Pages /Count ' + pageCount + ' /Kids [' + kids + '] >>');
  let nextAnnotationId = pageId(pageCount + 1);

  function writePage(pageNumber, jpeg, links = []) {
    const page = pageId(pageNumber);
    const content = page + 1;
    const image = page + 2;
    const annotations = links.map(({ pageNumber: destination, rect }) => {
      const id = nextAnnotationId++;
      object(id, '<< /Type /Annot /Subtype /Link /Rect [' + rect.join(' ') +
        '] /Border [0 0 0] /Dest [' + pageId(destination) + ' 0 R /Fit] >>');
      return id + ' 0 R';
    });
    const annotationList = annotations.length ? ' /Annots [' + annotations.join(' ') + ']' : '';
    object(page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Recipe ' +
      image + ' 0 R >> >> /Contents ' + content + ' 0 R' + annotationList + ' >>');
    const commands = encoder.encode('q\n595 0 0 842 0 0 cm\n/Recipe Do\nQ');
    object(content, '<< /Length ' + commands.length + ' >>', commands);
    object(image, '<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB ' +
      '/BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>', jpeg);
  }

  for (let index = 0; index < indexPageCount; index += 1) {
    const start = index * entriesPerIndexPage;
    const entries = recipes.slice(start, start + entriesPerIndexPage).map((recipe, offset) => ({
      title: recipe.title,
      pageNumber: indexPageCount + start + offset + 1
    }));
    const { jpeg, links } = drawRecipeIndex(entries);
    writePage(index + 1, jpeg, links);
  }
  recipes.forEach((recipe, index) => {
    writePage(indexPageCount + index + 1, drawRecipe(recipe, metadata));
  });
  const xref = length;
  write('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) write(String(offset).padStart(10, '0') + ' 00000 n \n');
  write('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, { type: 'application/pdf' });
}
