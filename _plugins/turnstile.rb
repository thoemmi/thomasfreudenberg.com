Jekyll::Hooks.register :site, :after_init do |site|
  key = ENV['TURNSTILE_SITE_KEY']
  next if key.nil?

  # Accept the public widget format used by this site, not a test key or a longer secret.
  unless key.match?(/\A0x[A-Za-z0-9_-]{22}\z/)
    raise Jekyll::Errors::FatalException, 'Expected a public Turnstile site key in TURNSTILE_SITE_KEY'
  end

  site.config['turnstile']['site_key'] = key
end
