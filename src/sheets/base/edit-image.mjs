/** Profile image picker: the `editImage` action of every sheet and builder window (`this.document` is the document to update). */
export async function onEditImage(event, target) {
  const attr = target.dataset.edit || 'img';
  const document = this.document;
  const FilePickerClass = globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  const picker = new FilePickerClass({
    type: 'image',
    current: foundry.utils.getProperty(document, attr),
    callback: (path) => document.update({ [attr]: path })
  });
  return picker.browse();
}
