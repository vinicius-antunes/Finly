"""Start unrelated browser scenarios with Finly's initial setup completed."""

def after_notification_setup(page):
    page.add_init_script("""
      if (window === window.top && /^https?:$/.test(location.protocol) && !localStorage.getItem('finly-notifications-v1'))
        localStorage.setItem('finly-notifications-v1', '{"onboarded":true}');
    """)
    return page
