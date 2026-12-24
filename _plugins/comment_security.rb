require 'sanitize'
require 'nokogiri'
require 'uri'
require 'cgi'
require 'digest'

module CommentSecurityFilters
  COMMENT_HTML = {
    elements: %w[a b blockquote br code del div em h1 h2 h3 h4 h5 h6 hr i li ol p pre s strong ul],
    attributes: { 'a' => %w[href title], 'div' => %w[class], 'pre' => %w[class], 'code' => %w[class] },
    protocols: { 'a' => { 'href' => ['http', 'https', 'mailto', :relative] } },
    add_attributes: { 'a' => { 'rel' => 'nofollow ugc' } },
    remove_contents: %w[script style iframe object embed svg math]
  }.freeze

  def comment_security_available(_input)
    %i[safe_comment_markdown safe_comment_url safe_comment_gravatar proxy_comment_avatar].all? { |name| respond_to?(name) }
  end

  def preserve_legacy_xml(input, comment_id, comment_slug)
    text = input.to_s
    # Only repair the exact historical messages; all other input takes the normal sanitizer path.
    fingerprint = Digest::SHA256.hexdigest(text)
    if comment_id == '2e795560-23e5-11ed-8e5f-f98d52f196c5' && comment_slug == 'dont-copy-my-referenced-assemblies' &&
       fingerprint == '9e5616fb61bf0151027f4fec543a842b28c873d565616079bad5c62f9d0b5243'
      start = text.index('<Target Name="ClearReferenceCopyLocalPaths"')
      finish = text.index('</Target>', start) if start
      if finish
        finish += '</Target>'.length
        return text[0...start] + '<pre><code>' + CGI.escapeHTML(text[start...finish]) + '</code></pre>' + text[finish..]
      end
    elsif comment_id == 'dsq-1955296083' && comment_slug == 'mixing-c-and-vb-net-in-one-assembly' &&
          fingerprint == '0c9f641fe02c242e31dcf1f294ae0957278708bc397a8fba55b7fed01ac331ba'
      return text.sub('<exec>', '&lt;exec&gt;')
    elsif comment_id == 'dsq-1955295727' && comment_slug == 'images-relative-vs-absolute' &&
          fingerprint == 'd66e48d85082ab7390559769ea5c2fc27f29665659ff431302f972c027e7e721'
      tag = '<img alt="Cool" src="/files/archive/smiley_cool.gif" border="0" />'
      return text.sub(tag, '<code>' + CGI.escapeHTML(tag) + '</code>')
    end
    text
  end

  def safe_comment_markdown(input, comment_id = nil, comment_slug = nil)
    converter = @context.registers[:site].find_converter_instance(Jekyll::Converters::Markdown)
    classes = { 'div' => ['language-plaintext highlighter-rouge', 'highlight'], 'pre' => ['highlight'], 'code' => ['language-plaintext highlighter-rouge'] }
    transformer = lambda do |env|
      node = env[:node]
      if classes.key?(env[:node_name]) && !classes.fetch(env[:node_name]).include?(node['class'])
        node.remove_attribute('class')
      end
    end
    source = preserve_legacy_xml(input, comment_id, comment_slug)
    config = COMMENT_HTML.merge(transformers: [transformer])
    cleaned = Sanitize.fragment(converter.convert(source), config)
    fragment = Nokogiri::HTML5.fragment(cleaned)
    fragment.css('a[href]').drop(5).each { |link| link.remove_attribute('href') }
    result = fragment.to_html

    # The theme runs markdownify again; verify that its output still satisfies
    # the same policy. If not, render the original source as inert text.
    safe_after_theme = lambda do |candidate|
      rendered = Nokogiri::HTML5.fragment(converter.convert(candidate))
      rechecked = Nokogiri::HTML5.fragment(Sanitize.fragment(rendered.to_html, config))
      rendered.to_html == rechecked.to_html && rendered.css('a[href]').length <= 5
    end
    unless safe_after_theme.call(result)
      result = '<pre><code>' + CGI.escapeHTML(source) + '</code></pre>'
      raise 'Comment is unsafe after the theme Markdown conversion' unless safe_after_theme.call(result)
    end
    result
  end

  def safe_comment_url(input)
    value = input.to_s
    uri = URI.parse(value)
    return '' unless %w[http https].include?(uri.scheme&.downcase) && uri.host && !uri.userinfo
    return '' if value.match?(/[\s\x00-\x1f\x7f]/)

    value
  rescue URI::InvalidURIError
    ''
  end

  def safe_comment_gravatar(input)
    value = input.to_s
    value.match?(/\A(?:[0-9a-f]{32}|[0-9a-f]{64})\z/) ? value : ''
  end

  def proxy_comment_avatar(input)
    fragment = Nokogiri::HTML5.fragment(input.to_s)
    avatars = fragment.css('img.comment__avatar')
    raise 'Unexpected theme comment avatar markup' unless avatars.length == 1

    avatar = avatars.first
    match = avatar['src'].to_s.match(/\Ahttps:\/\/www\.gravatar\.com\/avatar\/((?:[0-9a-f]{32}|[0-9a-f]{64})?)\?d=mm&s=80\z/)
    raise 'Unexpected theme comment avatar URL' unless match

    identifier = match[1].empty? ? 'default' : match[1]
    avatar['src'] = @context.registers[:site].baseurl.to_s + '/avatars/' + identifier
    fragment.to_html
  end
end

Liquid::Template.register_filter(CommentSecurityFilters)
