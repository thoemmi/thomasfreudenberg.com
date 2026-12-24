require 'jekyll'
require 'nokogiri'
require 'open3'
require 'tmpdir'

def configured_site_key(value)
  previous = ENV['TURNSTILE_SITE_KEY']
  ENV['TURNSTILE_SITE_KEY'] = value
  Jekyll::Site.new(Jekyll.configuration('quiet' => true)).config.dig('turnstile', 'site_key')
ensure
  ENV['TURNSTILE_SITE_KEY'] = previous
end

public_key = '0x' + 'a' * 22
raise 'Missing public key override' unless configured_site_key(public_key) == public_key
raise 'Default build must remain keyless' unless configured_site_key(nil).to_s.empty?
['', 'not-a-key', '1x00000000000000000000AA', '0x' + 'a' * 33, public_key + "\n"].each do |invalid|
  configured_site_key(invalid)
  raise 'Invalid deployment key accepted'
rescue Jekyll::Errors::FatalException => error
  raise unless error.message.include?('TURNSTILE_SITE_KEY')
end

Dir.mktmpdir('turnstile-build-') do |destination|
  output, status = Open3.capture2e(
    { 'JEKYLL_ENV' => 'production', 'TURNSTILE_SITE_KEY' => nil },
    'bundle', 'exec', 'jekyll', 'build', '--strict_front_matter',
    '--config', '_config.yml,tests/turnstile-config.yml', '--destination', destination
  )
  raise "Test build failed:\n#{output}" unless status.success?

  forms = 0
  Dir.glob("#{destination}/archive/**/index.html").each do |path|
    page = Nokogiri::HTML(File.read(path))
    form = page.at_css('#comment-worker-form')
    next unless form

    forms += 1
    widget = form.at_css('#comment-turnstile')
    raise "Missing test widget: #{path}" unless widget && widget['data-sitekey'] == '1x00000000000000000000AA'
    raise "Unexpected implicit widget: #{path}" if widget['class'].to_s.split.include?('cf-turnstile')
    raise "Premature Turnstile connection: #{path}" if page.at_css('script[src*="challenges.cloudflare.com"], link[href*="challenges.cloudflare.com"]')
  end
  raise "Missing article forms: #{forms}" if forms < 232

  puts "Turnstile test build passed: #{forms} article forms."
end
