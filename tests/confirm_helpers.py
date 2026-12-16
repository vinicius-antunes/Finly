"""Answer the Finly confirmation dialog (AlertDialog) that replaced the browser's confirm()."""


def confirm_app(page, accept=True, contains=None):
    dialog = page.get_by_role("alertdialog")
    dialog.wait_for()
    text = dialog.inner_text()
    if contains is not None:
        assert contains in text, (contains, text)
    buttons = dialog.locator('[data-slot="alert-dialog-footer"] button')
    (buttons.last if accept else buttons.first).click()
    dialog.wait_for(state="hidden")
    return text
