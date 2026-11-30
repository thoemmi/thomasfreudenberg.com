require 'nokogiri'
require 'open3'
require 'tmpdir'

Dir.mktmpdir('turnstile-build-') do |destination|
  output, status = Open3.capture2e(
    { 'JEKYLL_ENV' => 'production' },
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
